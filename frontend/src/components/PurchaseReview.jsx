import { useRef, useState } from 'react';
import { api } from '../api';

const copy = {
  uk: ['Залишити відгук', 'Відгук залишено', 'Оцінка продавця', 'Коментар (необов’язково)', 'Опублікувати', 'Публікуємо…', 'Скасувати', 'Не вдалося опублікувати відгук. Спробуй ще раз.'],
  pl: ['Dodaj opinię', 'Opinia dodana', 'Ocena sprzedawcy', 'Komentarz (opcjonalnie)', 'Opublikuj', 'Publikowanie…', 'Anuluj', 'Nie udało się dodać opinii. Spróbuj ponownie.'],
  en: ['Leave a review', 'Review submitted', 'Seller rating', 'Comment (optional)', 'Publish', 'Publishing…', 'Cancel', 'Could not publish your review. Try again.'],
};

export default function PurchaseReview({ orderId, productId, reviewed, language }) {
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const [rating, setRating] = useState('');
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const pending = useRef(false);
  const [start, done, ratingLabel, commentLabel, publish, publishing, cancel, failed] = copy[language] || copy.pl;

  async function submit(event) {
    event.preventDefault();
    if (pending.current || !rating) return;
    pending.current = true;
    setBusy(true);
    setError(false);
    try {
      await api('/trust/reviews', {
        method: 'POST',
        body: JSON.stringify({ orderId, productId, rating: Number(rating), comment }),
      });
      setSaved(true);
    } catch (requestError) {
      if (requestError.code === 'REVIEW_ALREADY_EXISTS') setSaved(true);
      else setError(true);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  if (reviewed || saved) return <span className="purchase-review__done" role="status">✓ {done}</span>;
  return (
    <div className="purchase-review">
      {!open ? (
        <button className="quiet-button" type="button" onClick={() => setOpen(true)}>{start}</button>
      ) : (
        <form onSubmit={submit} aria-busy={busy}>
          <label>{ratingLabel}
            <select value={rating} required disabled={busy} onChange={(event) => setRating(event.target.value)}>
              <option value="">—</option>
              {[5, 4, 3, 2, 1].map((value) => <option key={value} value={value}>{value} / 5</option>)}
            </select>
          </label>
          <label>{commentLabel}<textarea value={comment} maxLength={500} disabled={busy} onChange={(event) => setComment(event.target.value)} /></label>
          {error && <p role="alert">{failed}</p>}
          <div className="purchase-review__actions">
            <button className="primary-button" type="submit" disabled={busy || !rating}>{busy ? publishing : publish}</button>
            <button className="quiet-button" type="button" disabled={busy} onClick={() => { setOpen(false); setError(false); }}>{cancel}</button>
          </div>
        </form>
      )}
    </div>
  );
}
