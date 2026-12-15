import { useEffect, useState } from "react";
import { isIosSafari, isStandaloneDisplay, listenForInstallPrompt } from "../pwa";

const IOS_KEY = "road-trip-weather:ios-install-tip";
const ANDROID_DISMISS_KEY = "road-trip-weather:android-install-dismissed";

type DeferredPrompt = {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

export function InstallHint() {
  const [androidPrompt, setAndroidPrompt] = useState<DeferredPrompt | null>(null);
  const [showIos, setShowIos] = useState(false);
  const [showAndroid, setShowAndroid] = useState(false);

  useEffect(() => {
    if (isStandaloneDisplay()) return;
    if (isIosSafari() && localStorage.getItem(IOS_KEY) !== "1") {
      setShowIos(true);
    }
    if (localStorage.getItem(ANDROID_DISMISS_KEY) === "1") return;
    return listenForInstallPrompt((event) => {
      setAndroidPrompt(event);
      setShowAndroid(true);
    });
  }, []);

  if (isStandaloneDisplay()) return null;

  if (showAndroid && androidPrompt) {
    return (
      <aside className="install-hint" role="status">
        <p>Install Road Trip Weather on your home screen for a full-screen trip planner.</p>
        <div className="install-actions">
          <button
            type="button"
            className="install-primary"
            onClick={async () => {
              await androidPrompt.prompt();
              const choice = await androidPrompt.userChoice;
              setShowAndroid(false);
              setAndroidPrompt(null);
              if (choice.outcome === "dismissed") localStorage.setItem(ANDROID_DISMISS_KEY, "1");
            }}
          >
            Install
          </button>
          <button
            type="button"
            className="install-dismiss"
            onClick={() => {
              localStorage.setItem(ANDROID_DISMISS_KEY, "1");
              setShowAndroid(false);
            }}
          >
            Not now
          </button>
        </div>
      </aside>
    );
  }

  if (!showIos) return null;

  return (
    <aside className="install-hint" role="status">
      <p>
        Add this to your Home Screen: tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>.
      </p>
      <div className="install-actions">
        <button
          type="button"
          className="install-dismiss"
          onClick={() => {
            localStorage.setItem(IOS_KEY, "1");
            setShowIos(false);
          }}
        >
          Got it
        </button>
      </div>
    </aside>
  );
}
