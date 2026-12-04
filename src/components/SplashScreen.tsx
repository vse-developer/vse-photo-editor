import React from 'react';

interface SplashScreenProps {
  visible: boolean;
  hiding: boolean;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({ visible, hiding }) => {
  if (!visible) return null;
  const cls = hiding ? 'app-splash is-hiding' : 'app-splash';
  return (
    <div
      className={cls}
      id="app-splash"
      role="status"
      aria-live="polite"
      aria-label="Loading VSE Photo Editor"
    >
      <div className="app-splash-content">
        <img
          src="./icons/splash-logo.png"
          alt="VSE Photo Editor"
          className="app-splash-logo"
          width={1108}
          height={520}
        />
        <div className="app-splash-loader" aria-hidden="true">
          <span className="app-splash-loader-bar" />
        </div>
      </div>
    </div>
  );
};
