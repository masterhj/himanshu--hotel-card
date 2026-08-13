import { useState } from 'react';
import { askAssistant, useAssistant } from '../../api/assistant';
import type { AssistantMessage, CartProposal } from '../../api/assistant';
import type { Menu } from '../../api/types';
import { ApiError } from '../../lib/apiClient';
import { formatPaise } from '../../lib/money';
import { DietMark } from '../../components/ItemBadges';
import { useCart } from '../../state/CartProvider';

type Props = { sessionId: number; menu: Menu; restaurantSlug: string };

export default function AssistantPanel({ sessionId, menu, restaurantSlug }: Props) {
  const assistant = useAssistant(sessionId);
  const { dispatch } = useCart();

  const [turns, setTurns] = useState<AssistantMessage[]>([]);
  const [streaming, setStreaming] = useState('');
  const [proposals, setProposals] = useState<CartProposal[]>([]);
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (assistant.isPending || !assistant.data?.available) return null;

  const history = [...assistant.data.data, ...turns];

  const accept = (proposal: CartProposal) => {
    const item = menu.categories
      .flatMap((category) => category.items)
      .find((candidate) => candidate.id === proposal.menuItemId);

    if (!item) {
      setError('That dish is no longer on the menu.');
      return;
    }

    dispatch({
      type: 'add',
      restaurantSlug,
      item,
      modifiers: proposal.modifiers.map((modifier) => ({
        id: modifier.id,
        name: modifier.name,
        priceDeltaPaise: modifier.priceDeltaPaise,
      })),
      quantity: proposal.quantity,
    });

    setProposals((current) => current.filter((candidate) => candidate !== proposal));
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();

    const asked = question.trim();
    if (!asked || busy) return;

    setBusy(true);
    setError(null);
    setQuestion('');
    setTurns((current) => [...current, { role: 'user', content: asked }]);

    let answer = '';

    try {
      await askAssistant(sessionId, asked, (assistantEvent) => {
        if (assistantEvent.type === 'token') {
          answer += assistantEvent.value;
          setStreaming(answer);
        }
        if (assistantEvent.type === 'proposal') {
          setProposals((current) => [...current, assistantEvent.proposal]);
        }
        if (assistantEvent.type === 'error') setError(assistantEvent.message);
      });

      if (answer.trim()) {
        setTurns((current) => [...current, { role: 'assistant', content: answer.trim() }]);
      }
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : 'The assistant did not answer.');
    } finally {
      setStreaming('');
      setBusy(false);
    }
  };

  return (
    <section className="rc-card p-3 mb-4" aria-labelledby="assistant-heading">
      <h2 className="h6 mb-2" id="assistant-heading">
        Ask about the menu
      </h2>

      {history.length > 0 && (
        <ul className="list-unstyled vstack gap-2 mb-3">
          {history.map((turn, index) => (
            <li
              key={index}
              className={turn.role === 'user' ? 'text-body-secondary small' : 'small'}
            >
              <strong>{turn.role === 'user' ? 'You' : 'Assistant'}: </strong>
              {turn.content}
            </li>
          ))}
        </ul>
      )}

      {streaming && (
        <p className="small mb-3" aria-live="polite">
          <strong>Assistant: </strong>
          {streaming}
        </p>
      )}

      {proposals.length > 0 && (
        <div className="d-flex flex-wrap gap-2 mb-3">
          {proposals.map((proposal, index) => (
            <button
              key={index}
              type="button"
              className="btn btn-outline-primary btn-sm d-inline-flex align-items-center gap-2"
              onClick={() => accept(proposal)}
            >
              <DietMark isVeg={proposal.isVeg} />
              Add {proposal.quantity} × {proposal.name}
              <span className="text-body-secondary">{formatPaise(proposal.totalPaise)}</span>
            </button>
          ))}
        </div>
      )}

      {error && (
        <div className="alert alert-warning py-2 small" role="alert">
          {error}
        </div>
      )}

      <form className="d-flex gap-2" onSubmit={submit}>
        <label className="visually-hidden" htmlFor="assistant-input">
          Ask about the menu
        </label>
        <input
          id="assistant-input"
          className="form-control form-control-sm"
          placeholder="Something not too spicy, no dairy?"
          maxLength={500}
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          disabled={busy}
        />
        <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !question.trim()}>
          {busy ? 'Thinking...' : 'Ask'}
        </button>
      </form>

      <p className="small text-body-secondary mt-2 mb-0">
        Allergen information is entered by kitchen staff and is best-effort. It is never a
        substitute for telling staff about a severe allergy. Suggestions are added to your cart only
        when you tap them.
      </p>
    </section>
  );
}
