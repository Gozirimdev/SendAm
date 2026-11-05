import { Routes, Route } from 'react-router-dom';
import Navbar from './components/Navbar.jsx';
import Footer from './components/Footer.jsx';
import Home from './pages/Home.jsx';
import Onboard from './pages/Onboard.jsx';
import PaymentConfirm from './pages/PaymentConfirm.jsx';
import NotFound from './pages/NotFound.jsx';

export default function App() {
  return (
    <div className="flex flex-col min-h-screen bg-gray-50 text-dark font-sans">
      <Navbar />
      <main className="flex-grow w-full min-w-0">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/onboard" element={<Onboard />} />
          <Route path="/confirm-payment" element={<PaymentConfirm />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
      <Footer />
    </div>
  );
}
