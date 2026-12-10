import { useEffect, useState } from "react";
import { isConfigured } from "./lib/supabase";
import { HomePage } from "./pages/Home";
import { RafflePage } from "./pages/Raffle";
import { AdminPage } from "./pages/Admin";
import { EditRafflePage } from "./pages/EditRaffle";

type Route =
  | { page: "home" }
  | { page: "admin" }
  | { page: "raffle"; id: string }
  | { page: "edit"; id: string };

const UUID = "[0-9a-f-]{36}";

/** Hash routing keeps the app a static SPA: no server rewrites needed on Vercel. */
function parseHash(hash: string): Route {
  if (/^#\/admin\/?$/i.test(hash)) return { page: "admin" };
  const edit = new RegExp(`^#\\/r\\/(${UUID})\\/editar$`, "i").exec(hash);
  if (edit) return { page: "edit", id: edit[1] };
  const raffle = new RegExp(`^#\\/r\\/(${UUID})$`, "i").exec(hash);
  if (raffle) return { page: "raffle", id: raffle[1] };
  return { page: "home" };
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

  switch (route.page) {
    case "raffle":
      return <RafflePage raffleId={route.id} />;
    case "edit":
      return <EditRafflePage raffleId={route.id} />;
    case "admin":
      return <AdminPage />;
    default:
      return <HomePage />;
  }
}
