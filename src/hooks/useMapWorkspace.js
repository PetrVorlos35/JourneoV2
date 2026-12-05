import { useCallback, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import api from '../services/api';
import usePlaces from './usePlaces';
import { useDialog } from '../components/ui/DialogModal';
import { PLACE_CATEGORIES, PLACE_STATUSES } from '../components/map/placeConfig';

// Rozpracované místo má na mapě vlastní špendlík — tímhle id se pozná.
export const DRAFT_MARKER_ID = '__draft__';

// Filtry žijí v URL, aby přežily odchod na detail a návrat zpět (i refresh).
// Prefix `place*`, ať se nepotkají s parametry detailu výletu (?view, ?day…).
const FILTER_PARAMS = { status: 'placeStatus', category: 'placeCategory', tripId: 'placeTrip' };
const CATEGORY_KEYS = new Set(PLACE_CATEGORIES.map((c) => c.key));
const EMPTY_FILTERS = { status: null, category: null, tripId: null };

// Odpovídá místo filtrům? `skip` vynechá jednu dimenzi — z toho se počítají
// fasetové počty (kolik míst by zbylo, kdyby se změnila jen tahle hodnota).
const matchesFilters = (place, filters, skip = null) =>
  (skip === 'status' || !filters.status || place.status === filters.status) &&
  (skip === 'category' || !filters.category || place.category === filters.category) &&
  (skip === 'tripId' || !filters.tripId || String(place.tripId) === String(filters.tripId));

const countBy = (items, key) => {
  const counts = {};
  for (const item of items) {
    const value = item[key] == null ? '' : String(item[key]);
    counts[value] = (counts[value] || 0) + 1;
  }
  return counts;
};

/**
 * Stav a chování mapy míst: výběr, rozpracované místo, přesouvání špendlíku,
 * ukládání a mazání. Sdílí ho globální mapa (MapPage) i mapa výletu (TripMap)
 * skrze společnou immerzivní plochu (MapWorkspaceView), aby stejná interakce
 * nežila ve více kopiích.
 *
 * `tripId` váže vznikající místa na výlet (a přednastaví je jako navštívená);
 * bez něj jde o osobní místa na globální mapě.
 */
export default function useMapWorkspace({ tripId = null, canEdit = true } = {}) {
  const { t, i18n } = useTranslation();
  const { confirmDialog, ModalPortal } = useDialog();
  const { places, loading, saving, refresh, savePlace, deletePlace } = usePlaces({ tripId });

  const [searchParams, setSearchParams] = useSearchParams();
  const statusParam = searchParams.get(FILTER_PARAMS.status);
  const categoryParam = searchParams.get(FILTER_PARAMS.category);
  const tripParam = searchParams.get(FILTER_PARAMS.tripId);
  // Neplatné hodnoty z URL se tiše ignorují. Mapa výletu filtr výletu nemá.
  const filters = useMemo(
    () => ({
      status: PLACE_STATUSES.includes(statusParam) ? statusParam : null,
      category: CATEGORY_KEYS.has(categoryParam) ? categoryParam : null,
      tripId: !tripId && tripParam ? tripParam : null,
    }),
    [statusParam, categoryParam, tripParam, tripId]
  );

  // Zápis filtrů do URL — replace, ať každé ťuknutí na štítek nepřidává
  // záznam do historie. Ostatní parametry stránky zůstávají.
  const setFilters = useCallback(
    (nextOrUpdater) => {
      setSearchParams(
        (prev) => {
          const params = new URLSearchParams(prev);
          const current = {
            status: params.get(FILTER_PARAMS.status),
            category: params.get(FILTER_PARAMS.category),
            tripId: params.get(FILTER_PARAMS.tripId),
          };
          const next = typeof nextOrUpdater === 'function' ? nextOrUpdater(current) : nextOrUpdater;
          for (const [key, param] of Object.entries(FILTER_PARAMS)) {
            const value = next?.[key];
            if (value == null || value === '') params.delete(param);
            else params.set(param, String(value));
          }
          return params;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  const clearFilters = useCallback(() => setFilters(EMPTY_FILTERS), [setFilters]);
  const [selectedId, setSelectedId] = useState(null);
  const [focus, setFocus] = useState(null);
  const [draft, setDraft] = useState(null);
  const [isMoving, setIsMoving] = useState(false);
  const [isLocating, setIsLocating] = useState(false);

  // Stabilní identita rozpracovaného místa: přesun mění souřadnice, ale
  // formulář se kvůli tomu nesmí resetovat (viz PlaceForm).
  const draftKeyRef = useRef(0);
  const nextDraftKey = () => (draftKeyRef.current += 1);

  const defaultStatus = tripId ? 'visited' : 'wishlist';

  const visiblePlaces = useMemo(
    () => places.filter((place) => matchesFilters(place, filters)),
    [places, filters]
  );

  const activeFilterCount =
    (filters.status ? 1 : 0) + (filters.category ? 1 : 0) + (filters.tripId ? 1 : 0);

  // Fasetové počty: u každé hodnoty filtru kolik míst by bylo vidět, kdyby
  // se zvolila ona (ostatní aktivní filtry platí dál). `all` = bez téhle dimenze.
  const facetCounts = useMemo(() => {
    const forStatus = places.filter((place) => matchesFilters(place, filters, 'status'));
    const forCategory = places.filter((place) => matchesFilters(place, filters, 'category'));
    const forTrip = places.filter((place) => matchesFilters(place, filters, 'tripId'));
    return {
      status: { all: forStatus.length, ...countBy(forStatus, 'status') },
      category: { all: forCategory.length, ...countBy(forCategory, 'category') },
      tripId: { all: forTrip.length, ...countBy(forTrip, 'tripId') },
    };
  }, [places, filters]);

  // Rozepsané místo dostane vlastní špendlík, upravované uložené místo se
  // kreslí na (možná přesunuté) pozici z formuláře — obojí proto, aby bylo
  // vidět, o kterém bodě se zrovna bavíme. Do DB jde až uložení.
  const markers = useMemo(() => {
    if (!draft) return visiblePlaces;
    if (draft.id) {
      return visiblePlaces.map((place) =>
        String(place.id) === String(draft.id)
          ? {
              ...place,
              lat: draft.lat,
              lng: draft.lng,
              // Živý náhled: kategorie/stav z rozpracované editace, ať špendlík
              // mění vzhled hned při ťuknutí ve formuláři, ne až po uložení.
              category: draft.category ?? place.category,
              status: draft.status ?? place.status,
            }
          : place
      );
    }
    return [
      ...visiblePlaces,
      {
        id: DRAFT_MARKER_ID,
        lat: draft.lat,
        lng: draft.lng,
        name: draft.name || t('map.sheet.newTitle'),
        category: draft.category || 'sight',
        status: draft.status || defaultStatus,
      },
    ];
  }, [visiblePlaces, draft, defaultStatus, t]);

  const selectedPlace = useMemo(
    () => places.find((place) => String(place.id) === String(selectedId)) || null,
    [places, selectedId]
  );

  // Trasa vede přes místa přiřazená ke dnům, v jejich pořadí. Počítá se
  // z markerů, takže při přesouvání špendlíku jde spojnice hned s ním.
  const route = useMemo(
    () =>
      markers
        .filter((place) => place.dayIndex != null)
        .sort((a, b) => a.dayIndex - b.dayIndex)
        .map((place) => ({ lat: place.lat, lng: place.lng })),
    [markers]
  );

  const focusPlace = useCallback((place) => {
    setSelectedId(place.id);
    setFocus({ lat: place.lat, lng: place.lng, zoom: 14 });
  }, []);

  // Adresa, město a země ke kliknutému bodu. Je to jen bonus — když
  // Nominatim mlčí, místo se uloží se samotnými souřadnicemi.
  const fillAddress = useCallback(
    async (lat, lng) => {
      try {
        const { result } = await api.geo.reverse(lat, lng, i18n.language);
        if (!result) return;
        setDraft((prev) =>
          prev && prev.lat === lat && prev.lng === lng
            ? { ...prev, name: result.name, address: result.address, countryCode: result.countryCode, city: result.city }
            : prev
        );
      } catch {
        // Ticho záměrně — formulář už je otevřený a adresa není povinná.
      }
    },
    [i18n.language]
  );

  const closeDraft = useCallback(() => {
    setDraft(null);
    setIsMoving(false);
  }, []);

  // Živá aktualizace rozpracovaného místa z formuláře (kategorie, stav) —
  // přepíše jen předaná pole, identitu draftu (id / draftKey / souřadnice)
  // nechá být, takže se formulář pod rukama neresetuje.
  const updateDraft = useCallback((patch) => {
    setDraft((prev) => (prev ? { ...prev, ...patch } : prev));
  }, []);

  // Založení nového místa na daných souřadnicích.
  const startCreate = useCallback(
    (lat, lng) => {
      if (!canEdit) return;
      setDraft({
        draftKey: nextDraftKey(),
        lat,
        lng,
        ...(tripId ? { tripId } : {}),
        source: 'manual',
        status: defaultStatus,
        category: 'sight',
      });
      fillAddress(lat, lng);
    },
    [canEdit, tripId, defaultStatus, fillAddress]
  );

  // Přesun rozpracovaného špendlíku — vyplněná pole zůstávají, název se
  // dotáhne znovu (a přepíše jen ten, který uživatel neupravil).
  const moveDraft = useCallback(
    (lat, lng) => {
      setDraft((prev) =>
        prev ? { ...prev, lat, lng, name: undefined, address: null, countryCode: null, city: null } : prev
      );
      fillAddress(lat, lng);
    },
    [fillAddress]
  );

  // Přesun uloženého místa. Souřadnice žijí v rozpracovaném stavu, do
  // databáze je zapíše až uložení formuláře — dokud neuložíš, jde couvnout.
  const movePlace = useCallback(
    (lat, lng) => {
      setDraft((prev) => (prev ? { ...prev, lat, lng, address: null, countryCode: null, city: null } : prev));
      setIsMoving(false);
      fillAddress(lat, lng);
      toast.success(t('map.toasts.moved'));
    },
    [fillAddress, t]
  );

  // Souřadnice odkudkoli (klik do mapy, zaměřovač na mobilu) → podle stavu
  // buď zakládají místo, nebo přesouvají to rozpracované či upravované.
  const placeAt = useCallback(
    (lat, lng) => {
      if (!canEdit) return;
      if (draft?.id) {
        if (isMoving) movePlace(lat, lng);
        return;
      }
      if (draft) moveDraft(lat, lng);
      else startCreate(lat, lng);
    },
    [canEdit, draft, isMoving, movePlace, moveDraft, startCreate]
  );

  const handleMapClick = useCallback(({ lat, lng }) => placeAt(lat, lng), [placeAt]);

  // Dotažení špendlíku myší — jen u místa, které je zrovna otevřené.
  const handlePlaceMove = useCallback(
    (place, coords) => {
      if (!draft?.id || String(place.id) !== String(draft.id)) return;
      movePlace(coords.lat, coords.lng);
    },
    [draft, movePlace]
  );

  // Klik na špendlík rovnou otevře jeho formulář (prohlížeč jen přeletí).
  const handleSelectPlace = useCallback(
    (place) => {
      if (place.id === DRAFT_MARKER_ID) return;
      focusPlace(place);
      if (!canEdit) return;
      setIsMoving(false);
      setDraft(place);
    },
    [canEdit, focusPlace]
  );

  // Výběr ze seznamu — mapa na místo přeletí a otevře se jeho editace.
  const editPlace = useCallback(
    (place) => {
      focusPlace(place);
      setIsMoving(false);
      setDraft(place);
    },
    [focusPlace]
  );

  const handleSearchResult = useCallback(
    (result) => {
      setFocus({ lat: result.lat, lng: result.lng, zoom: 14 });
      if (!canEdit) return;
      setDraft({
        draftKey: nextDraftKey(),
        ...result,
        ...(tripId ? { tripId } : {}),
        source: 'search',
        status: defaultStatus,
        category: 'sight',
      });
    },
    [canEdit, tripId, defaultStatus]
  );

  const handleLocate = useCallback(() => {
    if (!navigator.geolocation) {
      toast.error(t('map.errors.geolocationUnsupported'));
      return;
    }

    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setIsLocating(false);
        const { latitude: lat, longitude: lng } = coords;
        setFocus({ lat, lng, zoom: 15 });
        if (!canEdit) return;
        setDraft({
          draftKey: nextDraftKey(),
          lat,
          lng,
          ...(tripId ? { tripId } : {}),
          source: 'gps',
          status: 'visited',
          category: 'sight',
        });
        fillAddress(lat, lng);
      },
      () => {
        setIsLocating(false);
        toast.error(t('map.errors.geolocationDenied'));
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }, [canEdit, tripId, fillAddress, t]);

  const handleSave = useCallback(
    async (payload) => {
      const saved = await savePlace(tripId ? { ...payload, tripId } : payload);
      if (saved) {
        closeDraft();
        setSelectedId(saved.id);
      }
      return saved;
    },
    [savePlace, tripId, closeDraft]
  );

  const handleDelete = useCallback(
    async (place) => {
      const ok = await confirmDialog({
        title: t('map.confirmDelete.title'),
        message: t('map.confirmDelete.message', { name: place.name }),
        variant: 'danger',
        confirmLabel: t('map.confirmDelete.confirm'),
      });
      if (!ok) return false;

      const deleted = await deletePlace(place);
      if (deleted) {
        closeDraft();
        setSelectedId(null);
      }
      return deleted;
    },
    [confirmDialog, deletePlace, closeDraft, t]
  );

  return {
    // data
    places,
    visiblePlaces,
    markers,
    route,
    selectedPlace,
    selectedId,
    loading,
    saving,
    refresh,
    // stav editace
    draft,
    isMoving,
    setIsMoving,
    isLocating,
    filters,
    setFilters,
    clearFilters,
    activeFilterCount,
    facetCounts,
    focus,
    setFocus,
    setSelectedId,
    // akce
    focusPlace,
    editPlace,
    handleSelectPlace,
    handleMapClick,
    handlePlaceMove,
    placeAt,
    startCreate,
    handleSearchResult,
    handleLocate,
    handleSave,
    handleDelete,
    closeDraft,
    updateDraft,
    // potvrzovací dialog patřící k mazání
    ModalPortal,
  };
}
