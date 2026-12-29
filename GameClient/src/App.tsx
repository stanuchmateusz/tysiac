import { Route, Router, type RouteSectionProps } from "@solidjs/router";
import { lazy, Suspense } from "solid-js";
import Notifications from "./components/modals/Notifications";
import { useDiscordLayout } from "./hooks/useDiscordLayout";
import Home from "./pages/Home";

const Lobby = lazy(() => import("./pages/Lobby"));
const Table = lazy(() => import("./pages/Table"));
const Replay = lazy(() => import("./pages/Replay"));
const Ranking = lazy(() => import("./pages/Ranking"));
const Profile = lazy(() => import("./pages/Profile"));
const GoogleCallback = lazy(() => import("./pages/GoogleCallback"));
const Watch = lazy(() => import("./pages/Watch"));
const Admin = lazy(() => import("./pages/Admin"));
const AdminSpectate = lazy(() => import("./pages/AdminSpectate"));
const AdminReplay = lazy(() => import("./pages/AdminReplay"));
const Rules = lazy(() => import("./pages/Rules"));
const Terms = lazy(() => import("./pages/Terms"));
const Privacy = lazy(() => import("./pages/Privacy"));
const Forbidden = lazy(() => import("./pages/errors/Forbidden"));
const NotFound = lazy(() => import("./pages/errors/NotFound"));

/** Loads the next screens while the player is still in the menu, so the game opens at once. */
const preloadGame = () => {
    void Lobby.preload();
    void Table.preload();
};
if ("requestIdleCallback" in window) window.requestIdleCallback(preloadGame, { timeout: 3000 });
else setTimeout(preloadGame, 1500);

const Shell = (props: RouteSectionProps) => {
    const { isEmbedded } = useDiscordLayout();
    return (
        <>
            <Notifications />
            <div class={`felt-bg flex flex-col items-center justify-center ${isEmbedded() ? "min-h-0 h-full overflow-auto" : "min-h-screen"}`}>
                <Suspense>{props.children}</Suspense>
            </div>
        </>
    );
};

const App = () => (
    <Router root={Shell}>
        <Route path={["/", "/join/:joinCode?"]} component={Home} />
        <Route path="/lobby/:gameCode" component={Lobby} />
        <Route path="/game/:gameCode" component={Table} />
        <Route path="/replay/:gameId" component={Replay} />
        <Route path="/ranking" component={Ranking} />
        <Route path="/profile" component={Profile} />
        <Route path="/auth/google/callback" component={GoogleCallback} />
        <Route path="/watch/:gameCode" component={Watch} />
        <Route path="/sys/panel" component={Admin} />
        <Route path="/sys/panel/spectate/:gameCode" component={AdminSpectate} />
        <Route path="/sys/panel/replay/:gameId" component={AdminReplay} />
        <Route path="/rules" component={Rules} />
        <Route path="/terms" component={Terms} />
        <Route path="/privacy" component={Privacy} />
        <Route path="/403" component={Forbidden} />
        <Route path="*" component={NotFound} />
    </Router>
);

export default App;
