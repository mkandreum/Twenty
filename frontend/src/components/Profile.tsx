import React, { useState, useEffect } from 'react';
import { Mail, Edit3, User as UserIcon, MapPin, Briefcase, Heart, Camera, Flag, Trash2, UserX } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { usePhotoModal } from '../contexts/PhotoModalContext';
import api, { apiError } from '../api';
import { User, Post } from '../types';
import CommentSection from './CommentSection';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { LiquidSegmented } from './LiquidUI';
import { FeedSkeleton, ProfileSkeleton } from './Skeletons';
import { GREEN, themeGlass } from '../liquid';
import { useTheme } from '../contexts/ThemeContext';

const PRIVACY_VALUES = ['public', 'friends', 'private'];
const PRIVACY_LABELS = ['Público', 'Amigos', 'Privado'];
import Cropper from 'react-easy-crop';
import { motion, AnimatePresence } from 'framer-motion';

const Profile: React.FC = () => {
   const { user, updateUser, logout } = useAuth();
   const { showToast } = useToast();
   const { id } = useParams<{ id: string }>();
   const [searchParams, setSearchParams] = useSearchParams();
   const { theme } = useTheme();

   // Desde el abanico "Subir → Foto de perfil": abrir el selector de foto
   useEffect(() => {
      if (searchParams.get('avatar') === '1' && !id) {
         setSearchParams({}, { replace: true });
         setTimeout(() => document.getElementById('avatar-input')?.click(), 400);
      }
   }, [searchParams, id]);
   const navigate = useNavigate();
   const { openPhoto } = usePhotoModal();
   const [profileUser, setProfileUser] = useState<User | null>(null);
   const [friends, setFriends] = useState<User[]>([]);
   const [friendStatus, setFriendStatus] = useState<'none' | 'pending_sent' | 'pending_received' | 'accepted' | 'self'>('self');
   const [friendshipId, setFriendshipId] = useState<number | null>(null);
   const [wallPosts, setWallPosts] = useState<Post[]>([]);
   const [wallInput, setWallInput] = useState('');
   const [isLoading, setIsLoading] = useState(true);
   const [isUploading, setIsUploading] = useState(false);
   const [isEditing, setIsEditing] = useState(false);
   const [isRestricted, setIsRestricted] = useState(false);
   const [editData, setEditData] = useState<Partial<User>>({});
   const [stats, setStats] = useState({ visits: 0 });
   const [recentVisitors, setRecentVisitors] = useState<User[]>([]);

   // Cropping states
   const [imageToCrop, setImageToCrop] = useState<string | null>(null);
   const [crop, setCrop] = useState({ x: 0, y: 0 });
   const [zoom, setZoom] = useState(1);
   const [croppedAreaPixels, setCroppedAreaPixels] = useState<any>(null);

   const isOwnProfile = !id || (user && user.id === Number(id));

   useEffect(() => {
      const fetchProfile = async () => {
         setIsLoading(true);
         try {
            const targetUserId = id ? Number(id) : user?.id;
            if (!targetUserId) return;

            let userData = user;
            if (id) {
               const userRes = await api.get(`/users/${id}`);
               userData = userRes.data.user;
            }
            setProfileUser(userData || null);
            setEditData(userData || {});

            if (targetUserId !== user?.id) {
               const statusRes = await api.get(`/friendships/status/${targetUserId}`);
               setFriendStatus(statusRes.data.status);
               setFriendshipId(statusRes.data.friendshipId);
            } else {
               setFriendStatus('self');
            }

            if (userData) {
               const [friendsRes, postsRes] = await Promise.all([
                  api.get(`/users/${userData.id}/friends`),
                  api.get(`/posts/user/${userData.id}`)
               ]);

               setFriends(friendsRes.data.friends);
               setWallPosts(postsRes.data.posts);

               if (!isOwnProfile) {
                  api.post(`/visit/${targetUserId}`).catch(e => console.error("Track visit error:", e));
               } else {
                  // Fetch stats and visitors for own profile
                  const [statsRes, visitorsRes] = await Promise.all([
                     api.get('/stats'),
                     api.get('/visitors')
                  ]);
                  setStats({ visits: statsRes.data.visits });
                  setRecentVisitors(visitorsRes.data.visitors);
               }
            }
         } catch (error) {
            console.error("Error loading profile data:", error);
         } finally {
            setIsLoading(false);
         }
      };

      fetchProfile();
      if (isOwnProfile) {
         // fetchInvitations(); // Removed from profile
      }
   }, [id, user, isOwnProfile]);

   /* Removed fetchInvitations */

   const handleUpdateProfile = async () => {
      if (!profileUser) return;
      try {
         const response = await api.put(`/users/${profileUser.id}`, editData);
         updateUser(response.data.user);
         setProfileUser(response.data.user);
         setIsEditing(false);
         showToast("Cambios guardados correctamente", "success");
      } catch (error) {
         console.error("Error updating profile:", error);
         showToast("Error al actualizar el perfil", "error");
      }
   };

   const [postImage, setPostImage] = useState<File | null>(null);

   const handlePostToWall = async () => {
      if (!wallInput.trim() && !postImage) return;

      try {
         const formData = new FormData();
         formData.append('content', wallInput);
         formData.append('type', postImage ? 'photo' : 'status');
         if (postImage) formData.append('image', postImage);

         const response = await api.post('/posts', formData, {
            headers: {
               'Content-Type': 'multipart/form-data'
            }
         });

         setWallPosts([response.data.post, ...wallPosts]);
         setWallInput('');
         setPostImage(null);
         showToast("Publicado correctamente", "success");
      } catch (error) {
         console.error("Error posting to wall:", error);
         showToast(apiError(error, "Error al publicar"), "error");
      }
   };

   const handleAddFriend = async () => {
      if (!profileUser) return;
      try {
         const res = await api.post('/friendships/request', { friendId: profileUser.id });
         setFriendStatus('pending_sent');
         setFriendshipId(res.data.friendship.id);
         showToast("Solicitud de amistad enviada", "success");
      } catch (e) {
         console.error(e);
         showToast("Error al enviar solicitud", "error");
      }
   };

   const handleAcceptFriend = async () => {
      if (!friendshipId) return;
      try {
         await api.put(`/friendships/${friendshipId}/accept`);
         setFriendStatus('accepted');
         showToast("Ahora sois amigos", "success");
      } catch (e) {
         console.error(e);
         showToast("Error al aceptar solicitud", "error");
      }
   };

   const handleRemoveFriend = async () => {
      if (!friendshipId || !confirm("¿Seguro que quieres eliminar a este amigo?")) return;
      try {
         await api.delete(`/friendships/${friendshipId}`);
         setFriendStatus('none');
         setFriendshipId(null);
         showToast("Amigo eliminado", "info");
      } catch (e) {
         console.error(e);
         showToast("Error al eliminar amigo", "error");
      }
   };
   const handleDeletePost = async (postId: number) => {
      if (!window.confirm("¿Estás seguro de que quieres borrar esta publicación?")) return;

      try {
         await api.delete(`/posts/${postId}`);
         setWallPosts(prev => prev.filter(p => p.id !== postId));
         showToast("Publicación borrada", "success");
      } catch (error) {
         console.error("Error deleting post:", error);
         showToast("No se pudo borrar la publicación", "error");
      }
   };

   const handleDeleteAccount = async () => {
      if (!profileUser) return;
      if (!window.confirm("¡ATENCIÓN! ¿Estás COMPLETAMENTE seguro de que quieres eliminar tu cuenta? Esta acción no se puede deshacer y perderás todos tus datos.")) return;

      const confirmInput = window.prompt("Para confirmar, escribe 'ELIMINAR' en mayúsculas:");
      if (confirmInput !== 'ELIMINAR') {
         showToast("Confirmación incorrecta", "error");
         return;
      }

      try {
         await api.delete(`/users/${profileUser.id}`);
         showToast("Cuenta eliminada correctamente. Hasta pronto.", "info");
         logout();
         navigate('/');
      } catch (error) {
         console.error("Error deleting account:", error);
         showToast("Error al eliminar la cuenta", "error");
      }
   };

   const onCropComplete = (_croppedArea: any, croppedAreaPixels: any) => {
      setCroppedAreaPixels(croppedAreaPixels);
   };

   const createImage = (url: string): Promise<HTMLImageElement> =>
      new Promise((resolve, reject) => {
         const image = new Image();
         image.addEventListener('load', () => resolve(image));
         image.addEventListener('error', (error) => reject(error));
         image.setAttribute('crossOrigin', 'anonymous');
         image.src = url;
      });

   const getCroppedImg = async (imageSrc: string, pixelCrop: any): Promise<Blob | null> => {
      const image = await createImage(imageSrc);
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');

      if (!ctx) return null;

      canvas.width = pixelCrop.width;
      canvas.height = pixelCrop.height;

      ctx.drawImage(
         image,
         pixelCrop.x,
         pixelCrop.y,
         pixelCrop.width,
         pixelCrop.height,
         0,
         0,
         pixelCrop.width,
         pixelCrop.height
      );

      return new Promise((resolve) => {
         canvas.toBlob((blob) => {
            resolve(blob);
         }, 'image/jpeg');
      });
   };

   const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      if (e.target.files && e.target.files.length > 0) {
         const reader = new FileReader();
         reader.readAsDataURL(e.target.files[0]);
         reader.onload = () => {
            setImageToCrop(reader.result as string);
         };
      }
   };

   const handleUploadCroppedAvatar = async () => {
      if (!imageToCrop || !croppedAreaPixels || !isOwnProfile) return;
      setIsUploading(true);

      try {
         const croppedImageBlob = await getCroppedImg(imageToCrop, croppedAreaPixels);
         if (!croppedImageBlob) throw new Error("Could not crop image");

         const formData = new FormData();
         formData.append('avatar', croppedImageBlob, 'avatar.jpg');

         const response = await api.post(`/users/${user!.id}/avatar`, formData, {
            headers: { 'Content-Type': 'multipart/form-data' }
         });

         // La respuesta solo trae id/nombre/avatar: se mezcla para no perder el resto de datos
         const newAvatar = response.data.user.avatar;
         updateUser({ ...user!, avatar: newAvatar });
         setProfileUser((prev: any) => (prev ? { ...prev, avatar: newAvatar } : prev));
         setImageToCrop(null);
         showToast("Foto de perfil actualizada", "success");
      } catch (error) {
         console.error("Error uploading avatar:", error);
         showToast(apiError(error, "Error al subir la foto"), "error");
      } finally {
         setIsUploading(false);
      }
   };

   const getAvatarUrl = (avatar?: string) => {
      if (!avatar) return `/api/proxy/avatar?name=${encodeURIComponent(profileUser?.name || 'User')}`;
      if (avatar.startsWith('http')) return avatar;
      return `${import.meta.env.VITE_API_URL?.replace('/api', '')}${avatar}`;
   };

   const renderActionButtons = () => {
      if (friendStatus === 'self') {
         return (
            <button
               onClick={() => setIsEditing(!isEditing)}
               className="flex items-center gap-1 bg-[var(--btn-soft-bg)] border border-[var(--border-color)] px-2 py-1 rounded-[3px] text-[11px] text-[var(--text-main)] font-bold hover:bg-[var(--btn-soft-hover)]"
            >
               <Edit3 size={12} /> {isEditing ? 'Cancelar' : 'Editar mi perfil'}
            </button>
         );
      }

      switch (friendStatus) {
         case 'none':
            return (
               <button
                  onClick={handleAddFriend}
                  className="flex items-center gap-1 bg-[#59B200] border border-[#4a9600] px-2 py-1 rounded-[3px] text-[11px] text-white font-bold hover:bg-[#4a9600]"
               >
                  <UserIcon size={12} /> Añadir a amigos
               </button>
            );
         case 'pending_sent':
            return (
               <button className="flex items-center gap-1 bg-[var(--btn-soft-bg)] border border-[var(--border-color)] px-2 py-1 rounded-[3px] text-[11px] text-[#999] cursor-default">
                  Solicitud enviada
               </button>
            );
         case 'pending_received':
            return (
               <div className="flex gap-2">
                  <button
                     onClick={handleAcceptFriend}
                     className="flex items-center gap-1 bg-[#59B200] border border-[#4a9600] px-2 py-1 rounded-[3px] text-[11px] text-white font-bold hover:bg-[#4a9600]"
                  >
                     Aceptar solicitud
                  </button>
               </div>
            );
         case 'accepted':
            return (
               <div className="flex gap-2">
                  <button className="flex items-center gap-1 bg-[var(--btn-soft-bg)] border border-[var(--border-color)] px-2 py-1 rounded-[3px] text-[11px] text-[var(--text-main)] hover:bg-[var(--btn-soft-hover)]">
                     <Mail size={12} /> Enviar mensaje
                  </button>
                  <button className="flex items-center gap-1 bg-[var(--btn-soft-bg)] border border-[var(--border-color)] px-2 py-1 rounded-[3px] text-[11px] text-[var(--text-main)] hover:bg-[var(--btn-soft-hover)] cursor-default">
                     Amigo
                  </button>
                  <button
                     onClick={handleRemoveFriend}
                     className="text-[10px] text-[#cc0000] hover:underline px-1"
                  >
                     (Eliminar)
                  </button>
               </div>
            );
         default:
            return null;
      }
   };

   if (isLoading) return <ProfileSkeleton />;
   if (!profileUser) return <div className="p-4">Usuario no encontrado</div>;

   return (
      <div className="bg-[var(--bg-color)] md:bg-[var(--card-bg)] md:rounded-[4px] md:border border-[var(--border-color)] p-3 md:p-4 min-h-[600px] transition-colors duration-200">
         <AnimatePresence>
            {imageToCrop && (
               <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
               >
                  <motion.div
                     initial={{ scale: 0.9, opacity: 0 }}
                     animate={{ scale: 1, opacity: 1 }}
                     exit={{ scale: 0.9, opacity: 0 }}
                     className="bg-[var(--card-bg)] rounded-lg overflow-hidden w-full max-w-[500px] flex flex-col border border-[var(--border-color)] transition-colors duration-200"
                  >
                     <div className="p-4 border-b border-[var(--border-soft)] flex justify-between items-center bg-[var(--card-bg)]">
                        <h3 className="font-bold text-[var(--text-main)]">Ajustar foto de perfil</h3>
                        <button onClick={() => setImageToCrop(null)} className="text-gray-400 hover:text-gray-600 transition-colors">×</button>
                     </div>

                     <div className="relative h-[300px] bg-[var(--bg-color)]">
                        <Cropper
                           image={imageToCrop}
                           crop={crop}
                           zoom={zoom}
                           aspect={1}
                           onCropChange={setCrop}
                           onCropComplete={onCropComplete}
                           onZoomChange={setZoom}
                        />
                     </div>

                     <div className="p-4 bg-[var(--card-bg)] flex flex-col gap-4">
                        <div className="flex items-center gap-4">
                           <span className="text-xs text-gray-500">Zoom</span>
                           <input
                              type="range"
                              value={zoom}
                              min={1}
                              max={3}
                              step={0.1}
                              onChange={(e) => setZoom(Number(e.target.value))}
                              className="flex-1"
                           />
                        </div>
                        <div className="flex justify-end gap-2">
                           <button
                              onClick={() => setImageToCrop(null)}
                              className="px-4 py-2 text-[12px] font-bold text-gray-500 hover:bg-[var(--bg-color)] rounded transition-colors"
                           >
                              Cancelar
                           </button>
                           <button
                              onClick={handleUploadCroppedAvatar}
                              disabled={isUploading}
                              className="px-6 py-2 bg-[#59B200] text-white text-[12px] font-bold rounded shadow-sm hover:bg-[#4a9600] disabled:opacity-50"
                           >
                              {isUploading ? 'Guardando...' : 'Guardar foto'}
                           </button>
                        </div>
                     </div>
                  </motion.div>
               </motion.div>
            )}
         </AnimatePresence>

         <div className="mb-4 md:mb-6 relative">
            <h1 className="text-[18px] md:text-[20px] font-bold text-[var(--text-main)] mb-1 transition-colors duration-200">
               {profileUser.name} {profileUser.lastName}
            </h1>
            {/* Status (latest thought) */}
            {profileUser.status && (
               <div className="bg-[#59B200]/5 border border-[#59B200]/20 rounded-md p-2 mb-3 text-[13px] italic text-[var(--text-main)] transition-colors duration-200">
                  <span className="font-bold text-[#59B200] not-italic mr-1">Estado:</span>
                  "{profileUser.status}"
               </div>
            )}

            {/* Bio (permanent description) */}
            {profileUser.bio && (
               <div className="text-[var(--text-main)] opacity-80 text-[12px] md:text-[13px] mb-3 border-b border-[var(--border-soft)] pb-3 pr-[80px] md:pr-0 transition-colors duration-200">
                  {profileUser.bio}
               </div>
            )}

            {!profileUser.bio && isOwnProfile && (
               <div className="text-gray-400 text-[12px] md:text-[13px] mb-3 border-b border-[var(--border-soft)] pb-3 italic transition-colors duration-200">
                  No has escrito una biografía todavía...
               </div>
            )}

            {/* Mobile visits counter */}
            {isOwnProfile && (
               <div className="md:hidden mt-2 mb-4 flex items-center gap-2">
                  <div className="flex items-center gap-1.5 bg-[#59B200]/10 px-2 py-0.5 rounded-full border border-[#59B200]/20">
                     <div className="w-1.5 h-1.5 bg-[#59B200] rounded-full animate-pulse"></div>
                     <span className="text-[11px] font-bold text-[#59B200]">
                        {stats.visits} visitas al perfil
                     </span>
                  </div>
               </div>
            )}
            <div className="absolute top-0 right-0">
               {renderActionButtons()}
            </div>
         </div>

         <div className="flex flex-col md:flex-row gap-6">
            <div className="w-full md:w-[30%] flex flex-col gap-4">
               <div className="p-1 bg-[var(--card-bg)] border border-[var(--border-color)] shadow-sm inline-block group relative cursor-pointer transition-colors duration-200">
                  <img
                     src={getAvatarUrl(profileUser.avatar)}
                     className="w-full h-auto min-h-[150px] object-cover group-hover:scale-[1.01] transition-transform"
                     alt="Profile"
                  />
                  {isOwnProfile && (
                     <label className="absolute inset-0 bg-black/50 flex flex-col items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer">
                        <Camera className="text-white mb-1" />
                        <span className="text-white text-xs font-bold">Cambiar foto</span>
                        <input
                           id="avatar-input"
                           type="file"
                           accept="image/*"
                           className="hidden"
                           onChange={handleAvatarChange}
                           disabled={isUploading}
                        />
                     </label>
                  )}
               </div>

               {/* Desktop visits counter */}
               {isOwnProfile && (
                  <div className="hidden md:flex items-center justify-center gap-1.5 py-1 bg-[var(--card-bg)] border border-[var(--border-color)] rounded-[2px] mt-1 transition-colors duration-200">
                     <span className="text-[11px] font-bold text-[#59B200]">{stats.visits} visitas al perfil</span>
                  </div>
               )}

               {isEditing ? (
                  <div className="bg-[var(--card-bg)] border border-[var(--border-color)] p-3 text-[11px] flex flex-col gap-2 overflow-hidden animate-in fade-in duration-200">
                     <div>
                        <label className="block font-bold text-gray-400 mb-1">Nombre</label>
                        <input
                           type="text"
                           className="w-full bg-[var(--input-bg)] text-[var(--input-text)] border border-[var(--border-color)] rounded-[2px] p-1.5 focus:border-[#59B200] outline-none transition-colors"
                           value={editData.name || ''}
                           onChange={(e) => setEditData({ ...editData, name: e.target.value })}
                        />
                     </div>
                     <div>
                        <label className="block font-bold text-[var(--text-muted)] mb-1">Apellidos</label>
                        <input
                           type="text"
                           className="w-full bg-[var(--input-bg)] text-[var(--input-text)] border border-[var(--border-color)] rounded-[2px] p-1.5 focus:border-[#59B200] outline-none transition-colors"
                           value={editData.lastName || ''}
                           onChange={(e) => setEditData({ ...editData, lastName: e.target.value })}
                        />
                     </div>
                     <div>
                        <label className="block font-bold text-gray-400 mb-1">Estado actual</label>
                        <input
                           type="text"
                           className="w-full bg-[var(--input-bg)] text-[var(--input-text)] border border-[var(--border-color)] rounded-[2px] p-1.5 focus:border-[#59B200] outline-none transition-colors"
                           value={editData.status || ''}
                           onChange={(e) => setEditData({ ...editData, status: e.target.value })}
                        />
                     </div>
                     <div>
                        <label className="block font-bold text-gray-400 mb-1">Biografía</label>
                        <textarea
                           className="w-full bg-[var(--input-bg)] text-[var(--input-text)] border border-[var(--border-color)] rounded-[2px] p-1.5 focus:border-[#59B200] outline-none transition-colors"
                           rows={3}
                           value={editData.bio || ''}
                           onChange={(e) => setEditData({ ...editData, bio: e.target.value })}
                           placeholder="Cuéntanos algo sobre ti..."
                        />
                     </div>
                     <div className="flex gap-2">
                        <div className="flex-1">
                           <label className="block font-bold text-[var(--text-muted)] mb-1">Sexo</label>
                           <select
                              className="w-full border border-[var(--border-color)] rounded-[2px] p-1"
                              value={editData.gender || ''}
                              onChange={(e) => setEditData({ ...editData, gender: e.target.value })}
                           >
                              <option value="">Selecciona</option>
                              <option value="Hombre">Hombre</option>
                              <option value="Mujer">Mujer</option>
                           </select>
                        </div>
                        <div className="w-16">
                           <label className="block font-bold text-[var(--text-muted)] mb-1">Edad</label>
                           <input
                              type="number"
                              className="w-full border border-[var(--border-color)] rounded-[2px] p-1"
                              value={editData.age || ''}
                              onChange={(e) => setEditData({ ...editData, age: Number(e.target.value) })}
                           />
                        </div>
                     </div>
                     <div>
                        <label className="block font-bold text-[var(--text-muted)] mb-1">Situación sentimental</label>
                        <input
                           type="text"
                           className="w-full border border-[var(--border-color)] rounded-[2px] p-1"
                           value={editData.relationshipStatus || ''}
                           onChange={(e) => setEditData({ ...editData, relationshipStatus: e.target.value })}
                           placeholder="Soltero, Casado..."
                        />
                     </div>
                     <div>
                        <label className="block font-bold text-[var(--text-muted)] mb-1">Localidad</label>
                        <input
                           type="text"
                           className="w-full border border-[var(--border-color)] rounded-[2px] p-1"
                           value={editData.location || ''}
                           onChange={(e) => setEditData({ ...editData, location: e.target.value })}
                        />
                     </div>
                     <div>
                        <label className="block font-bold text-[var(--text-muted)] mb-1">Privacidad del perfil</label>
                        <LiquidSegmented
                           items={PRIVACY_LABELS}
                           selected={Math.max(0, PRIVACY_VALUES.indexOf(editData.privacy || 'public'))}
                           onSelect={(i) => setEditData({ ...editData, privacy: PRIVACY_VALUES[i] })}
                           accent={GREEN}
                           onAccent="#ffffff"
                           content={theme === 'dark' ? '#cbd5e1' : '#555555'}
                           height={30}
                           glass={themeGlass(theme)}
                           className="lui-seg-vintage"
                        />
                        <p className="text-[9px] text-gray-400 mt-1 italic">
                           Controla quién puede ver tus fotos y muro.
                        </p>
                     </div>
                     <button
                        onClick={handleUpdateProfile}
                        className="bg-[#59B200] text-white font-bold py-1.5 rounded-[2px] border border-[#4a9600] mt-1 hover:bg-[#4a9600] transition-colors"
                     >
                        Guardar cambios
                     </button>

                     <div className="mt-4 pt-4 border-t border-[var(--border-soft)]">
                        <button
                           onClick={handleDeleteAccount}
                           className="flex items-center justify-center gap-1.5 w-full bg-[var(--card-bg)] text-[#cc0000] border border-[#cc0000] font-bold py-1.5 rounded-[2px] hover:bg-red-900/10 transition-colors text-[10px]"
                        >
                           <UserX size={12} /> Eliminar mi cuenta permanentemente
                        </button>
                     </div>
                  </div>
               ) : (
                  (profileUser.gender || profileUser.age || profileUser.relationshipStatus || profileUser.location || profileUser.occupation) ? (
                     <div className="bg-[var(--border-soft)] border-t border-b border-[var(--border-color)] p-2 text-[11px] text-[var(--text-main)] transition-colors duration-200">
                        {(profileUser.gender || profileUser.age) && (
                           <div className="flex items-center gap-2 mb-1.5 hover:translate-x-1 transition-transform">
                              <UserIcon size={12} className="text-[#888]" />
                              <span>{profileUser.gender || '?'}{profileUser.age ? `, ${profileUser.age} años` : ''}</span>
                           </div>
                        )}
                        {profileUser.relationshipStatus && (
                           <div className="flex items-center gap-2 mb-1.5 hover:translate-x-1 transition-transform">
                              <Heart size={12} className="text-[#888]" />
                              <span>{profileUser.relationshipStatus}</span>
                           </div>
                        )}
                        {profileUser.location && (
                           <div className="flex items-center gap-2 mb-1.5 hover:translate-x-1 transition-transform">
                              <MapPin size={12} className="text-[#888]" />
                              <span>{profileUser.location}</span>
                           </div>
                        )}
                        {profileUser.occupation && (
                           <div className="flex items-center gap-2 mb-1.5 hover:translate-x-1 transition-transform">
                              <Briefcase size={12} className="text-[#888]" />
                              <span>{profileUser.occupation}</span>
                           </div>
                        )}
                     </div>
                  ) : isOwnProfile ? (
                     <div className="bg-[var(--border-soft)] border-t border-b border-[var(--border-color)] p-2 text-[10px] text-gray-400 italic transition-colors duration-200">
                        Completa tu información personal...
                     </div>
                  ) : null
               )}

               <div>
                  <h3 className="text-[var(--text-secondary)] font-bold text-[12px] mb-2 border-b border-[var(--border-soft)] pb-1 flex justify-between items-center transition-colors duration-200">
                     <span>Amigos <span className="text-gray-500 font-normal">({friends.length})</span></span>
                     <span className="text-[10px] text-[var(--text-secondary)] hover:underline cursor-pointer font-normal transition-colors">Ver todos</span>
                  </h3>
                  <div className="grid grid-cols-3 gap-1">
                     {friends.slice(0, 9).map(friend => (
                        <div
                           key={friend.id}
                           className="cursor-pointer group relative hover:translate-y-[-2px] transition-transform"
                           onClick={() => navigate(`/profile/${friend.id}`)}
                        >
                           <img
                              src={getAvatarUrl(friend.avatar)}
                              className="w-full aspect-square object-cover border border-[#eee] group-hover:scale-105 transition-transform"
                              alt={friend.name}
                           />
                           <div className="text-[9px] text-center mt-0.5 truncate text-[#005599] group-hover:underline">
                              {friend.name.split(' ')[0]}
                           </div>
                        </div>
                     ))}
                  </div>
               </div>

               {isOwnProfile && recentVisitors.length > 0 && (
                  <div className="mt-2">
                     <h3 className="text-[var(--text-secondary)] font-bold text-[12px] mb-2 border-b border-[var(--border-soft)] pb-1 flex items-center justify-between transition-colors duration-200">
                        <span>Visitantes recientes <span className="text-gray-500 font-normal">({recentVisitors.length})</span></span>
                     </h3>
                     <div className="grid grid-cols-4 gap-1">
                        {recentVisitors.map(visitor => (
                           <div
                              key={visitor.id}
                              className="cursor-pointer group relative hover:translate-y-[-1px] transition-transform"
                              onClick={() => navigate(`/profile/${visitor.id}`)}
                              title={`${visitor.name} ${visitor.lastName}`}
                           >
                              <img
                                 src={getAvatarUrl(visitor.avatar)}
                                 className="w-full aspect-square object-cover border border-[#eee] group-hover:border-[#005599] transition-colors"
                                 alt={visitor.name}
                              />
                              <div className="text-[8px] text-center mt-0.5 truncate text-[var(--text-muted)]">
                                 {visitor.name}
                              </div>
                           </div>
                        ))}
                     </div>
                  </div>
               )}

               <div>
                  <h3 className="text-[var(--text-secondary)] font-bold text-[12px] mb-2 border-b border-[var(--border-soft)] pb-1 transition-colors duration-200">
                     Galería de fotos
                  </h3>
                  <button
                     onClick={() => navigate(id ? `/profile/photos/${id}` : '/profile/photos')}
                     className="w-full bg-[var(--border-soft)] border border-[var(--border-color)] p-2 text-[11px] text-[var(--text-secondary)] font-bold hover:opacity-80 transition-all flex items-center justify-center gap-2"
                  >
                     <Camera size={14} /> Ver fotos de {profileUser.name.split(' ')[0]}
                  </button>
               </div>
            </div>

            <div className="flex-1">
               {isOwnProfile && (
                  <div className="bg-[var(--border-soft)] p-3 rounded-[4px] border border-[var(--border-color)] mb-4 shadow-sm animate-in slide-in-from-right-2 duration-300 transition-colors duration-200">
                     <div className="text-[var(--text-secondary)] font-bold text-[12px] mb-1">Escribe algo en tu tablón...</div>
                     <textarea
                        className="w-full h-16 bg-[var(--input-bg)] text-[var(--input-text)] border border-[var(--border-color)] rounded-[2px] p-1 text-[12px] resize-none focus:border-[var(--text-secondary)] outline-none transition-colors"
                        value={wallInput}
                        onChange={(e) => setWallInput(e.target.value)}
                     ></textarea>
                     <div className="flex justify-between items-center mt-2">
                        <div className="flex items-center gap-2">
                           <input
                              type="file"
                              id="post-image"
                              className="hidden"
                              accept="image/*"
                              onChange={(e) => setPostImage(e.target.files?.[0] || null)}
                           />
                           <button
                              onClick={() => document.getElementById('post-image')?.click()}
                              className={`flex items-center gap-1 text-[11px] font-bold ${postImage ? 'text-[#59B200]' : 'text-[#888]'} hover:text-[var(--text-muted)] transition-colors`}
                           >
                              <Camera size={14} /> {postImage ? 'Imagen lista' : 'Adjuntar foto'}
                           </button>
                        </div>
                        <button
                           onClick={handlePostToWall}
                           className="bg-[#005599] text-white text-[11px] font-bold px-3 py-1 rounded-[3px] hover:bg-[#00447a] transition-colors shadow-sm"
                        >
                           Publicar
                        </button>
                     </div>
                  </div>
               )}

               <h3 className="text-[var(--text-main)] font-bold text-[13px] mb-3 pb-1 border-b border-[var(--border-soft)] transition-colors duration-200">Tablón</h3>

               <div className="flex flex-col">
                  {isLoading ? (
                     <FeedSkeleton count={2} />
                  ) : wallPosts.length === 0 ? (
                     <div className="p-4 text-center text-xs text-gray-500">No hay publicaciones en el tablón.</div>
                  ) : (
                     <>
                        {wallPosts.map((post, idx) => (
                           <div
                              key={post.id}
                              className={`flex gap-3 p-3 border-b border-[var(--border-soft)] ${idx % 2 === 0 ? 'bg-[var(--card-bg)]' : 'bg-[var(--border-soft)]'} hover:opacity-90 transition-all cursor-default group`}
                           >
                              <div className="w-10 flex-shrink-0">
                                 <img
                                    src={getAvatarUrl(post.user.avatar)}
                                    className="w-10 h-10 object-cover border border-[#ddd] cursor-pointer"
                                    onClick={() => navigate(`/profile/${post.user.id}`)}
                                    alt={post.user.name}
                                 />
                              </div>
                              <div className="flex-1">
                                 <div className="mb-1">
                                    <span
                                       className="text-[var(--text-secondary)] font-bold text-[13px] md:text-[14px] hover:underline cursor-pointer transition-colors duration-200"
                                       onClick={() => navigate(`/profile/${post.user.id}`)}
                                    >
                                       {post.user.name} {post.user.lastName}
                                    </span>
                                    {isOwnProfile && (
                                       <button
                                          onClick={(e) => {
                                             e.stopPropagation();
                                             handleDeletePost(post.id);
                                          }}
                                          className="ml-2 text-gray-500 hover:text-[#cc0000] inline-flex align-middle"
                                          title="Borrar publicación"
                                       >
                                          <Trash2 size={12} />
                                       </button>
                                    )}
                                    <div className="text-[var(--text-main)] text-[13px] md:text-[14px] font-bold mt-1 transition-colors duration-200"> {post.content}</div>
                                 </div>
                                 {post.image && (
                                    <div className="mb-2 mt-1">
                                       <img
                                          src={post.image.startsWith('http') ? post.image : `${import.meta.env.VITE_API_URL?.replace('/api', '')}${post.image}`}
                                          className="max-w-full max-h-[300px] rounded-[2px] border border-[#eee] cursor-pointer hover:scale-[1.01] transition-transform"
                                          onClick={() => {
                                             const photoObj = {
                                                id: post.id,
                                                url: post.image!,
                                                userId: post.userId,
                                                createdAt: post.createdAt,
                                                user: post.user,
                                                _count: post._count,
                                                photoTags: []
                                             } as any;
                                             openPhoto(photoObj, [photoObj]);
                                          }}
                                          alt="Post"
                                       />
                                    </div>
                                 )}
                                 <div className="text-[var(--text-muted)] text-[10px] mb-1 transition-colors duration-200">
                                    {new Date(post.createdAt).toLocaleDateString()}
                                 </div>
                                 <CommentSection
                                    postId={post.id}
                                    initialCommentsCount={post._count?.comments || 0}
                                 />
                              </div>
                           </div>
                        ))}
                     </>
                  )}
               </div>
            </div>
         </div>
      </div>
   );
};

export default Profile;