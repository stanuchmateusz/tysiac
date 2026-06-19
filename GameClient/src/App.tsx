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
import { NotificationProvider } from './utils/NotificationContext';
import Notifications from './components/modals/Notifications';

function App() {
  return (
    <NotificationProvider>
      <Notifications />
      <div className="flex flex-col items-center justify-center min-h-screen bg-gradient-to-br from-neutral-900 via-gray-900 to-blue-950">
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/join/:joinCode?" element={<Home />} />
            <Route path="/lobby/:gameCode" element={<Lobby />} />
            <Route path="/game/:gameCode" element={<Table />} />
            <Route path="/sys/panel" element={<Admin />} />
            <Route path="/sys/panel/spectate/:gameCode" element={<AdminSpectate />} />
            <Route path='/rules' element={<Rules />} />
            <Route path="/terms" element={<Terms />} />
            <Route path="/privacy" element={<Privacy />} />
            {/* Error pages */}
            <Route path="/403" element={<Forbidden />} />
            <Route path="/404" element={<NotFound />} />
            <Route path="*" element={<NotFound />} />
          </Routes>

        </BrowserRouter>
      </div>
    </NotificationProvider>
  )
}

export default App
