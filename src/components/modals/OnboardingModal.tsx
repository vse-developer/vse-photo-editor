import React from 'react';

interface OnboardingModalProps {
  open: boolean;
  onDismiss: () => void;
}

export const OnboardingModal: React.FC<OnboardingModalProps> = ({ open, onDismiss }) => {
  return (
    <div
      className={open ? 'modal-backdrop' : 'modal-backdrop is-hidden'}
      id="onboarding-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onDismiss();
      }}
    >
      <div className="modal-card onboarding-card">
        <h2 className="modal-title" id="onboarding-modal-title">
          Welcome to VSE Photo Editor
        </h2>
        <p className="modal-subtitle">Your non-destructive mobile darkroom in 3 quick steps:</p>

        <ol className="onboarding-steps">
          <li className="onboarding-step">
            <span className="onboarding-step-num" aria-hidden="true">
              1
            </span>
            <div className="onboarding-step-body">
              <strong className="onboarding-step-title">Import</strong>
              <span className="onboarding-step-desc">
                Add photos from your gallery or camera. Originals stay untouched on your device.
              </span>
            </div>
          </li>
          <li className="onboarding-step">
            <span className="onboarding-step-num" aria-hidden="true">
              2
            </span>
            <div className="onboarding-step-body">
              <strong className="onboarding-step-title">Edit</strong>
              <span className="onboarding-step-desc">
                Shape Light, Color, HSL, Tone Curve, Masks, Spot Removal, and Presets anytime.
              </span>
            </div>
          </li>
          <li className="onboarding-step">
            <span className="onboarding-step-num" aria-hidden="true">
              3
            </span>
            <div className="onboarding-step-body">
              <strong className="onboarding-step-title">Export</strong>
              <span className="onboarding-step-desc">
                Save crisp full-resolution JPG or PNG images individually or in batches.
              </span>
            </div>
          </li>
        </ol>

        <div className="modal-actions">
          <button
            type="button"
            id="onboarding-dismiss-btn"
            className="btn btn-primary onboarding-dismiss-btn"
            onClick={onDismiss}
          >
            Get started
          </button>
        </div>
      </div>
    </div>
  );
};
