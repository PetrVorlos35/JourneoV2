import { useTranslation } from 'react-i18next';
import UserAvatar from '../../ui/UserAvatar';

// Kdo položku přidal. Jen ve sdíleném výletu (víc členů) a jen když autora
// známe a pořád je členem; jinak nic, ať samostatný výlet zůstane čistý.
export const findAuthor = (members, createdBy) => (
  members.length > 1 && createdBy != null ? members.find((m) => m.id === createdBy) : null
);

const AuthorTag = ({ members, createdBy, compact = false }) => {
  const { t } = useTranslation();
  const author = findAuthor(members, createdBy);
  if (!author) return null;
  const label = t('tripDetail.author', { name: `${author.first_name} ${author.last_name || ''}`.trim() });

  if (compact) {
    return (
      <span title={label} className="shrink-0 inline-flex">
        <UserAvatar user={author} size="xs" />
        <span className="sr-only">{label}</span>
      </span>
    );
  }
  return (
    <span title={label} className="inline-flex items-center gap-1.5 min-w-0">
      <UserAvatar user={author} size="xs" className="!w-5 !h-5 text-[8px]" />
      <span className="truncate">{author.first_name}</span>
      <span className="sr-only">{label}</span>
    </span>
  );
};

export default AuthorTag;
