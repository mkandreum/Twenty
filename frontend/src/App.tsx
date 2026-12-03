import React, { Suspense, lazy } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import Login from './components/Login';
import Header from './components/Header';
import Feed from './components/Feed';
import Sidebar from './components/Sidebar';
import LeftPanel from './components/LeftPanel';
import ChatBar from './components/ChatBar';
import MobileNav from './components/MobileNav';
import { ThemeProvider } from './contexts/ThemeContext';
import { ViewState } from './types';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { SocketProvider } from './contexts/SocketContext';
import { ToastProvider } from './contexts/ToastContext';
import { PhotoModalProvider } from './contexts/PhotoModalContext';
import ToastContainer from './components/ToastContainer';
import PhotoModal from './components/PhotoModal';

// Secciones que se cargan solo cuando se abren (la primera carga pesa menos)
const Profile = lazy(() => import('./components/Profile'));
const Gallery = lazy(() => import('./components/Gallery'));
const People = lazy(() => import('./components/People'));
const ForgotPassword = lazy(() => import('./components/ForgotPassword'));
const ResetPassword = lazy(() => import('./components/ResetPassword'));

const AnimatedPage: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.15, ease: "linear" }}
    >
      <Suspense fallback={null}>{children}</Suspense>
    </motion.div>
  );
};

// Fuera de AppContent: antes se definía dentro del render y React lo trataba
// como un componente nuevo cada vez (se desmontaba todo lo de dentro).
const Layout = ({ children, view }: { children: React.ReactNode, view: ViewState }) => (
  <div className="min-h-screen pb-[40px] bg-[var(--bg-color)] transition-colors duration-200">
    <div className="main-content-container max-w-[980px] mx-auto px-0 sm:px-2">
      <div className={`flex flex-col md:flex-row md:gap-0 items-start ${view === ViewState.HOME || view === ViewState.PEOPLE ? 'md:bg-[var(--card-bg)] md:border md:border-[var(--border-color)] md:rounded-[4px] md:shadow-sm md:mt-4 transition-colors duration-200' : ''}`}>
        {view === ViewState.HOME && (
          <aside className="hidden md:block w-[190px] shrink-0 sticky top-[80px] border-r border-[var(--border-soft)] min-h-[calc(100vh-80px)]">
            <div className="p-3">
              <LeftPanel />
            </div>
          </aside>
        )}
        <main className={`flex-1 min-w-0 w-full bg-[var(--bg-color)] md:bg-transparent ${view === ViewState.PROFILE ? 'max-w-4xl mx-auto' : ''}`}>
          {children}
        </main>
        {(view === ViewState.HOME || view === ViewState.PEOPLE) && (
          <aside className="hidden lg:block w-[200px] shrink-0 sticky top-[80px] border-l border-[var(--border-soft)] min-h-[calc(100vh-80px)]">
            <div className="p-3">
              <Sidebar />
            </div>
          </aside>
        )}
      </div>
    </div>
  </div>
);

const AppContent = () => {
  const { isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <div className="flex h-screen items-center justify-center bg-[var(--bg-color)]">Cargando...</div>;
  }

  return (
    <>
    {/* Cabecera, avisos y chat fuera de las rutas: no se desmontan al navegar
        (antes la ventana de chat abierta se cerraba al cambiar de página) */}
    {isAuthenticated && <Header />}
    {isAuthenticated && <ToastContainer />}
    <AnimatePresence mode="wait" initial={false}>
      <Routes location={location} key={location.pathname}>
        <Route path="/login" element={
          isAuthenticated ? <Navigate to="/" /> : (
            <AnimatedPage>
              <Login />
            </AnimatedPage>
          )
        } />

        <Route path="/forgot-password" element={
          isAuthenticated ? <Navigate to="/" /> : (
            <AnimatedPage>
              <ForgotPassword />
            </AnimatedPage>
          )
        } />

        <Route path="/reset-password/:token" element={
          isAuthenticated ? <Navigate to="/" /> : (
            <AnimatedPage>
              <ResetPassword />
            </AnimatedPage>
          )
        } />

        <Route path="/" element={
          isAuthenticated ? (
            <AnimatedPage>
              <Layout view={ViewState.HOME}>
                <Feed />
              </Layout>
            </AnimatedPage>
          ) : <Navigate to="/login" />
        } />

        <Route path="/profile" element={
          isAuthenticated ? (
            <AnimatedPage>
              <Layout view={ViewState.PROFILE}>
                <Profile />
              </Layout>
            </AnimatedPage>
          ) : <Navigate to="/login" />
        } />

        <Route path="/profile/:id" element={
          isAuthenticated ? (
            <AnimatedPage>
              <Layout view={ViewState.PROFILE}>
                <Profile />
              </Layout>
            </AnimatedPage>
          ) : <Navigate to="/login" />
        } />

        <Route path="/profile/photos/:id" element={
          isAuthenticated ? (
            <AnimatedPage>
              <Layout view={ViewState.PROFILE}>
                <Gallery />
              </Layout>
            </AnimatedPage>
          ) : <Navigate to="/login" />
        } />

        <Route path="/profile/photos" element={
          isAuthenticated ? (
            <AnimatedPage>
              <Layout view={ViewState.PROFILE}>
                <Gallery />
              </Layout>
            </AnimatedPage>
          ) : <Navigate to="/login" />
        } />

        <Route path="/people" element={
          isAuthenticated ? (
            <AnimatedPage>
              <Layout view={ViewState.PEOPLE}>
                <People />
              </Layout>
            </AnimatedPage>
          ) : <Navigate to="/login" />
        } />

        <Route path="*" element={<Navigate to="/" />} />
      </Routes>
    </AnimatePresence>
    {isAuthenticated && <ChatBar />}
    {isAuthenticated && <MobileNav />}
    </>
  );
}

function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <SocketProvider>
          <PhotoModalProvider>
            <ToastProvider>
              <Router>
                <AppContent />
                <PhotoModal />
              </Router>
            </ToastProvider>
          </PhotoModalProvider>
        </SocketProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;