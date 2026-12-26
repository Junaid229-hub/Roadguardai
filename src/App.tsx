import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import Navbar from './components/layout/Navbar';
import LandingPage from './components/pages/LandingPage';
import CitizenPortal from './components/pages/CitizenPortal';
import AuthorityPortal from './components/pages/AuthorityPortal';
import RoadNetworkBackground from './components/background/RoadNetworkBackground';

export default function App() {
  return (
    <Router>
      <div className="relative min-h-screen bg-[#080D16] text-[#F1F5F9] font-sans selection:bg-[#35B6E8]/30 selection:text-[#F1F5F9]">
        <RoadNetworkBackground />
        <Navbar />
        <main className="relative z-10 pt-16">
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/citizen" element={<CitizenPortal />} />
            <Route path="/authority" element={<AuthorityPortal />} />
          </Routes>
        </main>
      </div>
    </Router>
  );
}
