import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui/Button/Button';
import { ErrorBanner } from '../../components/ui/ErrorBanner/ErrorBanner';
import { useConversations } from '../../hooks/useConversations';
import { useDeleteConversation } from '../../hooks/useDeleteConversation';
import type { ConversationOut } from '../../types/api';
import styles from './ConversationList.module.css';

export function ConversationList({ activeId }: { activeId?: string }) {
  const { data = [], error } = useConversations();
  const remove = useDeleteConversation();
  const navigate = useNavigate();

  function handleDelete({ id, title }: ConversationOut) {
    if (!window.confirm(`Delete conversation "${title ?? 'Untitled'}"?`)) return;
    remove.mutate(id, { onSuccess: () => id === activeId && navigate('/') });
  }

  return (
    <nav className={styles.panel} aria-label="Conversations">
      <Link to="/" className={styles.new}>
        New chat
      </Link>
      <ErrorBanner error={error ?? remove.error} />
      <ul className={styles.list}>
        {data.map((conversation) => (
          <li key={conversation.id} className={styles.item}>
            <NavLink
              to={`/chat/${conversation.id}`}
              className={({ isActive }) => `${styles.link} ${isActive ? styles.active : ''}`}
            >
              {conversation.title ?? 'Untitled'}
            </NavLink>
            <Button
              variant="danger"
              aria-label={`Delete ${conversation.title ?? 'Untitled'}`}
              onClick={() => handleDelete(conversation)}
            >
              ×
            </Button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
