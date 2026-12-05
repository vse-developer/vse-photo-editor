import React from 'react';

interface StarRatingBarProps {
  rating: number;
  disabled?: boolean;
  onRate: (star: number) => void;
}

/**
 * Compact 5-star rating selector placed below the photo preview.
 * Tapping an active star clears the rating back to 0 (no Undo/Redo step).
 */
export const StarRatingBar: React.FC<StarRatingBarProps> = ({
  rating,
  disabled = false,
  onRate,
}) => {
  const safeRating = Math.max(0, Math.min(5, Math.round(rating || 0)));

  return (
    <div
      className="editor-star-rating"
      id="editor-star-rating"
      role="group"
      aria-label={`Photo rating: ${safeRating} of 5 stars`}
    >
      {[1, 2, 3, 4, 5].map((star) => {
        const filled = star <= safeRating;
        const isCurrentToggle = star === safeRating;
        return (
          <button
            key={star}
            type="button"
            className={filled ? 'editor-star-btn is-filled' : 'editor-star-btn'}
            data-star-value={star}
            disabled={disabled}
            aria-pressed={filled}
            aria-label={
              isCurrentToggle
                ? `Clear ${star}-star rating`
                : `Rate photo ${star} star${star === 1 ? '' : 's'}`
            }
            title={
              isCurrentToggle
                ? `Tap again to clear rating (${star})`
                : `Rate ${star} star${star === 1 ? '' : 's'} (key ${star})`
            }
            onClick={() => onRate(star)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              {filled ? (
                <path d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z" />
              ) : (
                <path d="M22 9.24l-7.19-.62L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21 12 17.27 18.18 21l-1.63-7.03L22 9.24zM12 15.4l-3.76 2.27 1-4.28-3.32-2.88 4.38-.38L12 6.1l1.71 4.04 4.38.38-3.32 2.88 1 4.28L12 15.4z" />
              )}
            </svg>
          </button>
        );
      })}
    </div>
  );
};
