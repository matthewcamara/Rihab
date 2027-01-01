import { useEffect, useState } from "react";
import App from "./App";
import DemoBar from "./components/DemoBar";
import LandingPage from "./components/LandingPage";

const DASHBOARD_VIEWS = new Set([
  "overview",
  "activity",
  "coach",
  "professionals",
  "streak",
  "devices",
  "settings",
]);

function isDashboardHash(hash: string): boolean {
  const id = hash.replace(/^#/, "");
  return id === "demo" || DASHBOARD_VIEWS.has(id);
}

export default function Root() {
  const [inDemo, setInDemo] = useState(() => isDashboardHash(window.location.hash));

  useEffect(() => {
    const onHash = () => {
      const demo = isDashboardHash(window.location.hash);
      setInDemo(demo);
      if (demo && window.location.hash === "#demo") {
        window.history.replaceState(null, "", "#overview");
      }
    };
    onHash();
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const launchDemo = (view: string = "overview") => {
    window.location.hash = view;
    setInDemo(true);
    window.scrollTo({ top: 0 });
  };

  const backHome = () => {
    window.location.hash = "";
    setInDemo(false);
    window.scrollTo({ top: 0 });
  };

  const jumpToWaitlist = () => {
    setInDemo(false);
    window.location.hash = "waitlist";
    requestAnimationFrame(() => {
      setTimeout(() => {
        document.getElementById("waitlist")?.scrollIntoView({ behavior: "smooth" });
      }, 40);
    });
  };

  if (!inDemo) {
    return <LandingPage onLaunchDemo={launchDemo} />;
  }

  return (
    <>
      <DemoBar onBackHome={backHome} onJoinWaitlist={jumpToWaitlist} />
      <App />
    </>
  );
}
