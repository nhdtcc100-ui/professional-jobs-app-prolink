import React from 'react';
import { FileText, BookOpen, Pencil } from 'lucide-react';

interface ProfileTabsProps {
  activeTab: string;
  setActiveTab: (tab: any) => void;
  isMe: boolean;
}

export const ProfileTabs: React.FC<ProfileTabsProps> = ({ activeTab, setActiveTab, isMe }) => {
  const tabs = [
    { id: 'posts',    label: 'المنشورات', icon: FileText },
    { id: 'activity', label: 'الخبرة والمهارات', icon: BookOpen },
    ...(isMe ? [{ id: 'edit', label: 'تعديل الملف', icon: Pencil }] : [])
  ];

  return (
    <div className="px-3 py-2 border-t border-slate-100 dark:border-slate-800 grid grid-flow-col auto-cols-fr gap-1.5 bg-white dark:bg-slate-900 sticky top-0 z-20 shadow-sm">
      {tabs.map(tab => {
        const isActive = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id as any)}
            className={`
              min-w-0 w-full px-2.5 py-2 text-[11px] font-black transition-all flex items-center justify-center gap-1.5 rounded-xl overflow-hidden cursor-pointer
              ${isActive
                ? 'bg-[#0a66c2] text-white shadow-sm shadow-blue-600/20'
                : 'bg-slate-50 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }
            `}
          >
            <span className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 ${
              isActive
                ? 'bg-white/20 text-white'
                : 'bg-white dark:bg-slate-700 text-[#0a66c2] dark:text-blue-400'
            }`}>
              <tab.icon size={12} className="shrink-0" />
            </span>
            <span className="truncate leading-tight">{tab.label}</span>
          </button>
        );
      })}
    </div>
  );
};
