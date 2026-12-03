import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, Link, useLocation } from 'react-router-dom';
import { Bell, Camera, Image as ImageIcon, Search, User, X, MessageCircle, Tag, Mail, UserPlus, Sun, Moon } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import api from '../api';
import PhotoUploadModal from './PhotoUploadModal';
import { useSocket } from '../contexts/SocketContext';
import { usePhotoModal } from '../contexts/PhotoModalContext';
import { LiquidBadge, LiquidSegmented, LiquidToggle, showIsland, useFan } from './LiquidUI';
import { blueGlass, icons, RED, GREEN, BLUE, themeGlass } from '../liquid';

const NOTIF_FILTERS = ['Todo', 'Amigos', 'Comentarios', 'Mensajes'];
const matchesFilter = (n: any, f: number) => {
  if (f === 1) return ['friendship', 'friendship_accepted'].includes(n.type);
  if (f === 2) return ['comment_post', 'comment_photo', 'tag_post', 'tag_photo', 'like'].includes(n.type);
  if (f === 3) return n.type === 'message';
  return true;
};

const NOTIF_ICON: Record<string, string> = {
  message: icons.chat, friendship: icons.users, friendship_accepted: icons.users,
  like: icons.heart, comment_post: icons.comment, comment_photo: icons.comment,
  tag_photo: icons.tag, tag_post: icons.tag,
};

const Header: React.FC = () => {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showResults, setShowResults] = useState(false);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  // Notifications state
  const [notifications, setNotifications] = useState<any[]>([]);
  const [unreadNotifsCount, setUnreadNotifsCount] = useState(0);
  const [showNotifs, setShowNotifs] = useState(false);
  const [notifFilter, setNotifFilter] = useState(0);
  const { socket } = useSocket();
  const uploadBtnRef = useRef<HTMLButtonElement>(null);
  const notificationClickRef = useRef<((n: any) => void) | null>(null);

  // Mantener pulsado "Subir": abanico con lo que se puede publicar
  useFan(uploadBtnRef, [
    { label: 'Foto', icon: icons.camera, onSelect: () => document.getElementById('photo-upload')?.click() },
    { label: 'Estado', icon: icons.status, onSelect: () => { navigate('/'); setTimeout(() => document.getElementById('status-input')?.focus(), 300); } },
    { label: 'Foto de perfil', icon: icons.avatar, onSelect: () => navigate('/profile?avatar=1') },
    { label: 'Invitar', icon: icons.invite, onSelect: () => { navigate('/'); setTimeout(() => document.getElementById('invite-email')?.focus(), 300); } },
  ], { angles: [95, 165], radius: 150, glass: blueGlass });

  useEffect(() => {
    if (user) {
      fetchNotifications();
    }
  }, [user]);

  useEffect(() => {
    if (socket) {
      const handleNewNotification = (notification: any) => {
        setNotifications(prev => [notification, ...prev]);
        setUnreadNotifsCount(prev => prev + 1);
        // Aviso en directo en la isla; al tocarlo se abre como desde la lista
        if (notification?.content) {
          showIsland({
            title: notification.type === 'message' ? 'Nuevo mensaje' : '¡Novedades!',
            text: notification.content,
            icon: NOTIF_ICON[notification.type] || icons.bell,
            accent: notification.type === 'like' ? '#ff8fa3' : GREEN,
            onTap: () => notificationClickRef.current?.(notification),
          });
        }
      };

      socket.on('notification', handleNewNotification);
      return () => {
        socket.off('notification', handleNewNotification);
      };
    }
  }, [socket]);

  const fetchNotifications = async () => {
    try {
      const res = await api.get('/notifications');
      setNotifications(res.data.notifications);
      setUnreadNotifsCount(res.data.unreadCount ?? res.data.notifications.filter((n: any) => !n.read).length);
    } catch (e) {
      console.error('Error fetching notifications:', e);
    }
  };

  const handleMarkAsRead = async (id: number) => {
    try {
      await api.put(`/ notifications / ${id}/read`);
      setNotifications(prev => prev.map(n => n.id === id ? { ...n, read: true } : n));
      setUnreadNotifsCount(prev => Math.max(0, prev - 1));
    } catch (e) {
      console.error(e);
    }
  };

  const handleDeleteNotification = async (id: number) => {
    try {
      await api.delete(`/notifications/${id}`);
      setNotifications(prev => prev.filter(n => n.id !== id));
      setUnreadNotifsCount(prev => Math.max(0, prev - 1));
    } catch (e) {
      console.error('Error deleting notification:', e);
    }
  };

  const handleDeleteAllNotifications = async () => {
    if (!confirm('¿Seguro que quieres borrar todas las notificaciones?')) return;
    try {
      await api.delete('/notifications');
      setNotifications([]);
      setUnreadNotifsCount(0);
    } catch (e) {
      console.error('Error deleting all notifications:', e);
    }
  };

  const handleGroupAction = async (type: string) => {
    // Find notification IDs of this type
    const relatedNotifs = notifications.filter(n => {
      if (type === 'friendships') return n.type === 'friendship' || n.type === 'friendship_accepted';
      if (type === 'tags') return ['tag', 'tag_photo'].includes(n.type);
      if (type === 'comments') return ['comment', 'comment_photo', 'comment_post', 'tag'].includes(n.type);
      if (type === 'messages') return n.type === 'message';
      return false;
    });

    // Delete them all
    for (const notif of relatedNotifs) {
      await handleDeleteNotification(notif.id);
    }
  };

  useEffect(() => {
    const delayDebounceFn = setTimeout(() => {
      if (searchQuery.trim()) {
        handleSearch();
      } else {
        setSearchResults([]);
      }
    }, 300);

    return () => clearTimeout(delayDebounceFn);
  }, [searchQuery]);

  const handleSearch = async () => {
    setIsSearching(true);
    try {
      const res = await api.get(`/users/search?q=${searchQuery}`);
      setSearchResults(res.data.users);
    } catch (e) {
      console.error(e);
    } finally {
      setIsSearching(false);
    }
  };

  const handleNavigate = (path: string) => {
    navigate(path);
    setShowResults(false);
    setSearchQuery('');
  };

  const { openPhoto } = usePhotoModal();

  const handleNotificationClick = async (notif: any) => {
    // Mark as read first
    if (!notif.read) {
      await handleMarkAsRead(notif.id);
    }

    setShowNotifs(false);

    // Navigation logic
    try {
      if (['comment_photo', 'tag_photo'].includes(notif.type)) {
        // La foto puede ser de otra persona (p. ej. cuando te etiquetan):
        // primero se averigua su dueño y luego se carga su galería.
        const photoRes = await api.get(`/photos/${notif.relatedId}`);
        const ownerId = photoRes.data.photo.userId;
        const albumRes = await api.get(`/photos/user/${ownerId}`);
        const photos = albumRes.data.photos;
        const targetPhoto = photos.find((p: any) => p.id === notif.relatedId) || photoRes.data.photo;
        openPhoto(targetPhoto, photos);
      } else if (['comment_post', 'tag_post', 'status_post', 'video_post', 'photo_post'].includes(notif.type)) {
        handleNavigate('/');
      } else if (notif.type === 'message' && notif.relatedUserId) {
        handleNavigate(`/profile/${notif.relatedUserId}`);
      } else if (notif.type === 'friendship_accepted' && notif.relatedUserId) {
        handleNavigate(`/profile/${notif.relatedUserId}`);
      } else if (notif.type === 'friendship') {
        handleNavigate('/'); // Handled in Feed/Home
      } else {
        handleNavigate('/');
      }
    } catch (error) {
      console.error('Error handling notification click:', error);
      handleNavigate('/');
    }
  };

  notificationClickRef.current = handleNotificationClick;

  if (!user) return null;

  // Active link helper
  const isActive = (path: string) => location.pathname === path;

  return (
    <header className="fixed top-0 left-0 w-full h-[60px] bg-[#005599] z-50 border-b border-[#003366] shadow-sm">
      <div className="max-w-[980px] mx-auto h-full flex items-center justify-between px-2">

        {/* Left Side: Logo + Navigation */}
        <div className="flex items-center gap-1 md:gap-4 shrink-0">
          <div
            className="flex items-center cursor-pointer group"
            onClick={() => handleNavigate('/')}
          >
            <span className="text-white text-[18px] md:text-[24px] font-black tracking-tighter drop-shadow-md flex items-center gap-1">
              <span className="text-lg md:text-2xl">;)</span>
              twentty
            </span>
          </div>

          <nav className="hidden md:flex items-center gap-0.5 md:gap-1 pl-1 md:pl-4 overflow-x-auto no-scrollbar">
            <Link
              to="/"
              className={`flex items-center gap-1 px-1.5 md:px-3 py-1 rounded-md text-white transition-colors shrink-0 ${isActive('/') ? 'bg-black/10' : 'hover:bg-white/10'}`}
              title="Inicio"
            >
              <div className="w-5 h-5 flex items-center justify-center bg-white/10 rounded">
                <span className="text-[10px] font-bold">;)</span>
              </div>
              <span className="text-[12px] font-bold hidden md:inline">Inicio</span>
            </Link>

            <Link
              to="/profile/photos"
              className={`flex items-center gap-1 px-1.5 md:px-3 py-1 rounded-md text-white transition-colors shrink-0 ${isActive('/profile/photos') ? 'bg-black/10' : 'hover:bg-white/10'}`}
              title="Mis Fotos"
            >
              <ImageIcon size={16} className="opacity-80" />
              <span className="text-[12px] font-bold hidden lg:inline">Fotos</span>
            </Link>

            <Link
              to="/people"
              className={`flex items-center gap-1 px-1.5 md:px-3 py-1 rounded-md text-white transition-colors shrink-0 ${isActive('/people') ? 'bg-black/10' : 'hover:bg-white/10'}`}
              title="Gente"
            >
              <Search size={16} className="opacity-80" />
              <span className="text-[12px] font-bold hidden lg:inline">Gente</span>
            </Link>

            <Link
              to="/profile"
              className={`flex items-center px-1.5 md:px-3 py-1 rounded-md text-white transition-colors shrink-0 ${isActive('/profile') ? 'bg-black/10' : 'hover:bg-white/10'}`}
              title="Mi Perfil"
            >
              <User size={16} className="sm:hidden opacity-80" />
              <span className="text-[12px] font-bold hidden sm:inline">Perfil</span>
            </Link>
          </nav>
        </div>

        {/* Right Side: Search & Actions */}
        <div className="flex items-center justify-end gap-1.5 md:gap-2 flex-1 ml-2 md:ml-4 pr-1 md:pr-0">
          {/* Search Bar - Compact - Hidden on mobile */}
          <div className="relative shrink-1 min-w-[60px] max-w-[150px] hidden md:block">
            <input
              type="text"
              placeholder="Buscar..."
              className="w-full bg-[var(--input-bg)] border border-[var(--border-color)] text-[var(--input-text)] rounded-[3px] px-2 py-1 md:py-1.5 text-[12px] focus:outline-none focus:border-[#2B7BB9] transition-colors"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setShowResults(true);
              }}
              onFocus={() => setShowResults(true)}
              onBlur={() => setTimeout(() => setShowResults(false), 200)}
            />
            <Search className="absolute right-2 top-1.5 md:top-2 w-3 h-3 text-gray-400" />
          </div>


          <div className="flex items-center gap-1.5 md:gap-3 shrink-0">
            {/* Theme Toggle: interruptor de cristal en escritorio, icono en el móvil */}
            <div className="hidden md:flex items-center gap-1.5 text-white/80" title={theme === 'light' ? 'Modo Oscuro' : 'Modo Claro'}>
              <Sun size={13} />
              <LiquidToggle checked={theme === 'dark'} onChange={toggleTheme} label="Modo oscuro" accent="#1e3a5f" off="rgba(255,255,255,0.28)" className="lui-toggle-sm" />
              <Moon size={13} />
            </div>
            <motion.button
              whileTap={{ scale: 0.9 }}
              onClick={toggleTheme}
              className="md:hidden p-2 rounded-full hover:bg-black/10 text-white transition-colors"
              title={theme === 'light' ? 'Modo Oscuro' : 'Modo Claro'}
              aria-label={theme === 'light' ? 'Modo Oscuro' : 'Modo Claro'}
            >
              {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
            </motion.button>

            {/* Photo Upload */}
            <input
              type="file"
              id="photo-upload"
              className="hidden"
              accept="image/*"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setSelectedFile(file);
                setShowUploadModal(true);
                e.target.value = '';
              }}
            />
            <button
              ref={uploadBtnRef}
              onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
              onClick={() => document.getElementById('photo-upload')?.click()}
              title="Subir foto (mantén pulsado para más opciones)"
              className="bg-[#2B7BB9] text-white text-[10px] md:text-[11px] font-bold px-1.5 md:px-3 py-1 rounded-[3px] border border-[#1e5a8c] shadow-sm hover:bg-[#256ca3] transition-all flex items-center gap-1 shrink-0 px-2"
            >
              <span>Subir</span>
              <Camera size={14} />
            </button>

            {unreadNotifsCount >= 0 && (
              <div className="flex items-center gap-1 relative shrink-0">
                <motion.button
                  whileTap={{ scale: 0.9 }}
                  onClick={() => setShowNotifs(!showNotifs)}
                  className="relative p-2 rounded-full text-white hover:bg-black/10 transition-colors"
                  title="Notificaciones"
                  aria-label={`Notificaciones${unreadNotifsCount ? `: ${unreadNotifsCount} sin leer` : ''}`}
                >
                  <Bell size={17} />
                  <LiquidBadge value={unreadNotifsCount} color={RED} max={99} className="absolute -top-0.5 -right-0.5" />
                </motion.button>

                {/* Notifications Dropdown */}
                <AnimatePresence>
                  {showNotifs && (
                    <motion.div
                      initial={{ opacity: 0, y: -20, scale: 0.95 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -10, scale: 0.95 }}
                      transition={{ type: 'spring', damping: 25, stiffness: 350 }}
                      className="absolute top-[35px] right-0 w-[300px] md:w-[340px] bg-[var(--card-bg)] shadow-[0_8px_32px_rgba(0,0,0,0.2)] border border-[var(--border-color)] rounded-[4px] z-[100] text-left overflow-hidden ring-1 ring-black/5 origin-top-right transition-colors duration-200"
                    >
                      <div className="bg-[#005599] text-white p-3 flex justify-between items-center">
                        <div className="flex items-center gap-2">
                          <Bell size={14} className="animate-pulse" />
                          <span className="text-[12px] font-bold tracking-tight">Centro de Notificaciones</span>
                        </div>
                        <button
                          onClick={() => setShowNotifs(false)}
                          className="text-white/80 hover:text-white transition-colors"
                        >
                          <X size={16} />
                        </button>
                      </div>

                      <div className="max-h-[400px] overflow-y-auto no-scrollbar bg-[var(--card-bg)] transition-colors duration-200">
                        {notifications.length === 0 ? (
                          <div className="p-8 text-center text-gray-500 bg-[var(--card-bg)]">
                            <Bell size={24} className="mx-auto mb-2 opacity-20" />
                            <p className="text-[11px]">No tienes notificaciones</p>
                          </div>
                        ) : (
                          <motion.div
                            className="flex flex-col"
                            initial="hidden"
                            animate="visible"
                            variants={{
                              visible: {
                                transition: {
                                  staggerChildren: 0.05
                                }
                              }
                            }}
                          >
                            <div className="p-2 border-b border-[var(--border-soft)] bg-[var(--card-bg)] transition-colors duration-200">
                              <LiquidSegmented
                                items={NOTIF_FILTERS}
                                selected={notifFilter}
                                onSelect={setNotifFilter}
                                accent={BLUE}
                                onAccent="#ffffff"
                                content={theme === 'dark' ? '#cbd5e1' : '#555555'}
                                height={30}
                                glass={themeGlass(theme)}
                                className="lui-seg-vintage"
                              />
                              <div className="flex justify-end mt-1.5">
                                <button
                                  onClick={handleDeleteAllNotifications}
                                  className="text-[9px] text-gray-500 hover:text-red-500 font-bold uppercase transition-colors"
                                >
                                  Borrar todas
                                </button>
                              </div>
                            </div>
                            {notifications.filter(n => matchesFilter(n, notifFilter)).length === 0 && (
                              <p className="p-6 text-center text-[11px] text-gray-500">Nada por aquí</p>
                            )}
                            {notifications.filter(n => matchesFilter(n, notifFilter)).map((notif) => (
                              <motion.div
                                key={notif.id}
                                variants={{
                                  hidden: { opacity: 0, x: -10 },
                                  visible: { opacity: 1, x: 0 }
                                }}
                                onClick={() => handleNotificationClick(notif)}
                                className={`p-3 border-b border-[var(--border-soft)] cursor-pointer transition-colors flex gap-3 items-start group relative ${!notif.read ? 'bg-[#59B200]/10' : 'hover:bg-[var(--border-soft)]'}`}
                              >
                                <div className={`mt-0.5 p-1.5 rounded-full ${!notif.read ? 'bg-[#59B200] text-white shadow-sm' : 'bg-[var(--border-soft)] text-gray-400'}`}>
                                  {['comment_photo', 'comment_post'].includes(notif.type) && <MessageCircle size={14} />}
                                  {['tag_photo', 'tag_post'].includes(notif.type) && <Tag size={14} />}
                                  {['photo_post', 'video_post', 'status_post'].includes(notif.type) && <Bell size={14} />}
                                  {notif.type === 'message' && <Mail size={14} />}
                                  {['friendship', 'friendship_accepted'].includes(notif.type) && <UserPlus size={14} />}
                                </div>
                                <div className="flex-1 min-w-0">
                                  <p className={`text-[11px] leading-tight ${!notif.read ? 'text-[var(--text-main)] font-bold' : 'text-gray-400'}`}>
                                    {notif.content}
                                  </p>
                                  <p className="text-[9px] text-[#999] mt-1">
                                    {new Date(notif.createdAt).toLocaleString()}
                                  </p>
                                </div>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleDeleteNotification(notif.id);
                                  }}
                                  className="opacity-0 group-hover:opacity-100 p-1 text-gray-300 hover:text-red-500 transition-all"
                                >
                                  <X size={12} />
                                </button>
                                {!notif.read && (
                                  <div className="absolute left-1 top-1/2 -translate-y-1/2 w-1.5 h-1.5 bg-[#59B200] rounded-full shadow-[0_0_5px_rgba(89,178,0,0.5)]"></div>
                                )}
                              </motion.div>
                            ))}
                          </motion.div>
                        )}
                      </div>

                      <div className="bg-[var(--bg-color)] p-2 text-center border-t border-[var(--border-soft)] transition-colors duration-200">
                        <span className="text-[9px] text-gray-500 font-medium">
                          Twentty • Conectando personas
                        </span>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}

            <button
              onClick={logout}
              className="text-white text-[11px] font-bold hover:underline px-1 py-1 shrink-0"
              title="Salir"
            >
              Salir
            </button>
          </div>
        </div>
      </div>

      {showUploadModal && selectedFile && (
        <PhotoUploadModal
          file={selectedFile}
          onClose={() => {
            setShowUploadModal(false);
            setSelectedFile(null);
          }}
          onSuccess={() => { }}
        />
      )}
    </header>
  );
};

export default Header;