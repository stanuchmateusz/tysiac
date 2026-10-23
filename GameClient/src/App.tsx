import { BrowserRouter, Routes, Route } from 'react-router-dom';
import './App.css'
import Home from './pages/Home';
import Forbidden from './pages/errors/Forbidden';
import NotFound from './pages/errors/NotFound';
import Rules from './pages/Rules';
import Terms from './pages/Terms';
import Privacy from './pages/Privacy';
import Lobby from './pages/Lobby';
import Table from './pages/Table';
import Admin from './pages/Admin';
import AdminSpectate from './pages/AdminSpectate';
import AdminReplay from './pages/AdminReplay';
import Replay from './pages/Replay';
import Ranking from './pages/Ranking';
import Profile from './pages/Profile';
import GoogleCallback from './pages/GoogleCallback';
import Watch from './pages/Watch';
import { NotificationProvider } from './utils/NotificationContext';
import Notifications from './components/modals/Notifications';
import { useDiscordLayout } from './hooks/useDiscordLayout';

function AppShell() {
  const { isEmbedded } = useDiscordLayout();

  return (
    <div className={`felt-bg flex flex-col items-center justify-center ${isEmbedded ? "min-h-0 h-full overflow-auto" : "min-h-screen"}`}>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/join/:joinCode?" element={<Home />} />
          <Route path="/lobby/:gameCode" element={<Lobby />} />
          <Route path="/game/:gameCode" element={<Table />} />
          <Route path="/replay/:gameId" element={<Replay />} />
          <Route path="/ranking" element={<Ranking />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/auth/google/callback" element={<GoogleCallback />} />
          <Route path="/watch/:gameCode" element={<Watch />} />
          <Route path="/sys/panel" element={<Admin />} />
          <Route path="/sys/panel/spectate/:gameCode" element={<AdminSpectate />} />
          <Route path="/sys/panel/replay/:gameId" element={<AdminReplay />} />
          <Route path='/rules' element={<Rules />} />
          <Route path="/terms" element={<Terms />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/403" element={<Forbidden />} />
          <Route path="/404" element={<NotFound />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </div>
  );
}

function App() {
  return (
    <NotificationProvider>
      <Notifications />
      <AppShell />
    </NotificationProvider>
  )
}

export default App
