import React from 'react';
import { BrowserRouter as Router, Routes, Route, useLocation, Navigate, useParams } from 'react-router-dom';
import Header from './components/Header';
import Welcome from './pages/Welcome';
import EcommerceErp from './pages/EcommerceErp';
import ManufacturingErp from './pages/ManufacturingErp';
import RetailErp from './pages/RetailErp';
import DistributionErp from './pages/DistributionErp';
import EducationErp from './pages/EducationErp';
import RealEstateErp from './pages/RealEstateErp';
import HrmsPayroll from './pages/HrmsPayroll';
import InventoryManagement from './pages/InventoryManagement';
import FinanceAccounting from './pages/FinanceAccounting';
import ProjectManagement from './pages/ProjectManagement';
import ServiceManagement from './pages/ServiceManagement';
import ServiceBusinessErp from './pages/ServiceBusinessErp';
import HealthcareErp from './pages/HealthcareErp';
import BiometricAttendance from './pages/BiometricAttendance';
import CrmLeadManagement from './pages/CrmLeadManagement';
import AboutUs from './pages/AboutUs';
import ContactUs from './pages/ContactUs';
import Pricing from './pages/Pricing';
import TermsAndConditions from './pages/TermsAndConditions';
import PrivacyPolicy from './pages/PrivacyPolicy';
import Blog from './pages/Blog';
import BlogAdmin from './pages/BlogAdmin';
import ScrollToTop from './components/common/ScrollToTop';
import HeadManager from './components/common/HeadManager';
import Footer from './components/Footer';

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  componentDidCatch(error, errorInfo) {
    console.error('Application Render Error:', error, errorInfo);
  }
  handleResetAndReload = () => {
    try {
      sessionStorage.clear();
      localStorage.removeItem('vellko_cached_blogs');
      localStorage.removeItem('vellko_cached_categories');
      if (typeof caches !== 'undefined') {
        caches.keys().then(keys => keys.forEach(k => caches.delete(k))).catch(() => {});
      }
    } catch (e) {}
    window.location.href = window.location.pathname + '?refresh=' + Date.now();
  };
  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: '40px', textAlign: 'center', fontFamily: 'sans-serif' }}>
          <h2 style={{ color: '#DC1436' }}>Something went wrong loading this view.</h2>
          <p style={{ color: '#666' }}>{this.state.error?.message || 'Unknown error'}</p>
          <button 
            onClick={this.handleResetAndReload}
            style={{ padding: '10px 20px', background: '#DC1436', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold', marginTop: '16px' }}
          >
            Reload Page
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function LegacyPageRedirect() {
  const { slug } = useParams();
  if (!slug) return <Navigate to="/" replace />;
  const clean = slug.toLowerCase().trim();
  if (clean === 'about' || clean === 'about-us') return <Navigate to="/about" replace />;
  if (clean === 'contact' || clean === 'contact-us') return <Navigate to="/contact" replace />;
  if (clean === 'terms' || clean === 'terms-and-conditions') return <Navigate to="/terms-and-conditions" replace />;
  if (clean === 'privacy-policy') return <Navigate to="/privacy-policy" replace />;
  if (clean === 'ecommerce-erp') return <Navigate to="/e-commerce-erp" replace />;
  if (clean === 'pricing') return <Navigate to="/pricing" replace />;
  if (clean === 'blog' || /^\d+$/.test(clean)) return <Navigate to="/blog" replace />;
  return <Navigate to={`/${clean}`} replace />;
}

function AppContent() {
  const location = useLocation();
  const isAdminRoute = location.pathname.startsWith('/blog/admin');

  return (
    <ErrorBoundary>
      <HeadManager />
      {!isAdminRoute && <Header />}
      <Routes>
        <Route path="/" element={<Welcome />} />
        <Route path="/pricing" element={<Pricing />} />
        <Route path="/blog/admin" element={<BlogAdmin />} />
        <Route path="/blog" element={<Blog />} />
        <Route path="/blog/:slug" element={<Blog />} />
        <Route path="/crm-lead-management" element={<CrmLeadManagement />} />
        <Route path="/e-commerce-erp" element={<EcommerceErp />} />
        <Route path="/ecommerce-erp" element={<Navigate to="/e-commerce-erp" replace />} />
        <Route path="/manufacturing-erp" element={<ManufacturingErp />} />
        <Route path="/retail-erp" element={<RetailErp />} />
        <Route path="/distribution-erp" element={<DistributionErp />} />
        <Route path="/education-erp" element={<EducationErp />} />
        <Route path="/real-estate-erp" element={<RealEstateErp />} />
        <Route path="/hrms-payroll" element={<HrmsPayroll />} />
        <Route path="/biometric-attendance-management" element={<BiometricAttendance />} />
        <Route path="/biometric-attendance" element={<BiometricAttendance />} />
        <Route path="/inventory-management" element={<InventoryManagement />} />
        <Route path="/finance-accounting" element={<FinanceAccounting />} />
        <Route path="/project-management" element={<ProjectManagement />} />
        <Route path="/service-management" element={<ServiceManagement />} />
        <Route path="/service-business-erp" element={<ServiceBusinessErp />} />
        <Route path="/healthcare-erp" element={<HealthcareErp />} />
        <Route path="/about" element={<AboutUs />} />
        <Route path="/about-us" element={<Navigate to="/about" replace />} />
        <Route path="/contact" element={<ContactUs />} />
        <Route path="/contact-us" element={<Navigate to="/contact" replace />} />
        <Route path="/terms-and-conditions" element={<TermsAndConditions />} />
        <Route path="/terms" element={<Navigate to="/terms-and-conditions" replace />} />
        <Route path="/privacy-policy" element={<PrivacyPolicy />} />

        {/* Legacy /page/ and /pages/ Redirections */}
        <Route path="/page/privacy-policy" element={<Navigate to="/privacy-policy" replace />} />
        <Route path="/pages/privacy-policy" element={<Navigate to="/privacy-policy" replace />} />
        <Route path="/page/terms-and-conditions" element={<Navigate to="/terms-and-conditions" replace />} />
        <Route path="/pages/terms-and-conditions" element={<Navigate to="/terms-and-conditions" replace />} />
        <Route path="/page/terms" element={<Navigate to="/terms-and-conditions" replace />} />
        <Route path="/pages/terms" element={<Navigate to="/terms-and-conditions" replace />} />
        <Route path="/page/about" element={<Navigate to="/about" replace />} />
        <Route path="/pages/about" element={<Navigate to="/about" replace />} />
        <Route path="/page/about-us" element={<Navigate to="/about" replace />} />
        <Route path="/pages/about-us" element={<Navigate to="/about" replace />} />
        <Route path="/page/contact" element={<Navigate to="/contact" replace />} />
        <Route path="/pages/contact" element={<Navigate to="/contact" replace />} />
        <Route path="/page/contact-us" element={<Navigate to="/contact" replace />} />
        <Route path="/pages/contact-us" element={<Navigate to="/contact" replace />} />
        <Route path="/page/pricing" element={<Navigate to="/pricing" replace />} />
        <Route path="/pages/pricing" element={<Navigate to="/pricing" replace />} />
        <Route path="/page/blog" element={<Navigate to="/blog" replace />} />
        <Route path="/pages/blog" element={<Navigate to="/blog" replace />} />
        <Route path="/page/:slug" element={<LegacyPageRedirect />} />
        <Route path="/pages/:slug" element={<LegacyPageRedirect />} />
        <Route path="/page" element={<Navigate to="/" replace />} />
        <Route path="/pages" element={<Navigate to="/" replace />} />
      </Routes>
      {!isAdminRoute && <Footer />}
    </ErrorBoundary>
  );
}

function App() {
  return (
    <Router>
      <ScrollToTop />
      <AppContent />
    </Router>
  );
}

export default App;
