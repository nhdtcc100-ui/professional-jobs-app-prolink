import React from 'react';
import { ModernProfileView } from './ModernProfileView';
import { AppUser, Post } from '../../../types';

interface ProfilePageProps {
  profile: AppUser;
  isMe: boolean;
  isEditing?: boolean;
  user?: any;
  onBack?: () => void;
  onSave?: (updates: any) => Promise<void>;
  onSyncSignal?: () => void;
  isConnected?: boolean;
  handleRelocatePost?: (p: Post) => void;
  setRelocatingPost?: (p: Post) => void;
  addToast?: (m: string, t?: any) => void;
  onLike?: (id: string) => void;
  onDislike?: (id: string) => void;
  onAddComment?: (id: string, c: string) => void;
  setAppUser?: (user: any) => void;
  onMessageClick?: () => void;
  onCallClick?: (u: any) => void;
  onGoToSettings?: () => void;
  returnToJob?: any;
  onReturnToJob?: (job: any) => void;
  [key: string]: any;
}

export function ProfilePage({
  profile,
  isMe,
  isEditing,
  user,
  onBack,
  addToast,
  setAppUser,
  onMessageClick,
  onCallClick,
  returnToJob,
  onReturnToJob,
  returnToServiceUser,
}: ProfilePageProps) {
  return (
    <ModernProfileView
      profile={profile}
      isMe={isMe}
      isEditing={isEditing}
      user={user}
      onBack={onBack}
      addToast={addToast || (() => {})}
      setAppUser={setAppUser}
      onMessageClick={onMessageClick}
      onCallClick={() => onCallClick?.(profile)}
      showCallButton={!isMe}
      returnToJob={returnToJob}
      onReturnToJob={onReturnToJob}
      returnToServiceUser={returnToServiceUser}
    />
  );
}

export default ProfilePage;
