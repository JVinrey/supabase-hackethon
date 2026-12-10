import { useEffect, useState } from "react";
import { isConfigured } from "./lib/supabase";
import { HomePage } from "./pages/Home";
import { RafflePage } from "./pages/Raffle";

type Route = { page: "home" } | { page: "raffle"; id: string };

/** Hash routing keeps the app a static SPA: no server rewrites needed on Vercel. */
function parseHash(hash: string): Route {
  const match = /^#\/r\/([0-9a-f-]{36})$/i.exec(hash);
  return match ? { page: "raffle", id: match[1] } : { page: "home" };
}

function useHashRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash));
  useEffect(() => {
    const onChange = () => setRoute(parseHash(window.location.hash));
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return route;
}

export function App() {
  const route = useHashRoute();

  if (!isConfigured) {
    return (
      <main className="shell">
        <div className="panel alert">
          Faltan las variables <code>VITE_SUPABASE_URL</code> y{" "}
          <code>VITE_SUPABASE_ANON_KEY</code> en <code>.env.local</code>.
        </div>
      </main>
    );
  }

  return route.page === "raffle" ? <RafflePage raffleId={route.id} /> : <HomePage />;
}
