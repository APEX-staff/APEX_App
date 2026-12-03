import React from 'react';
import {
  LayoutDashboard,
  MessageSquare,
  Clock,
  CalendarOff,
  Settings,
  TrendingUp,
  CheckCircle2,
  AlertCircle,
  Users,
} from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';

export const DashboardView: React.FC = () => {
  const { tasks, projects, users } = useAppStore();

  const completedCount = tasks.filter((t) => t.status === 0).length;
  const inProgressCount = tasks.filter((t) => t.status === 2).length;
  const totalOtHours = tasks.reduce((sum, t) => sum + (t.hoursOt || 0), 0);

  return (
    <div className="flex-1 p-6 overflow-y-auto space-y-6">
      <div>
        <h1 className="text-2xl font-black text-slate-800 dark:text-slate-100">
          Tổng quan Dự án & Năng suất (Dashboard)
        </h1>
        <p className="text-xs text-slate-400 mt-1">
          Hệ thống điều hành cộng tác thiết kế kết cấu & giàn giáo APEX
        </p>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs">
            <span>Tổng công việc</span>
            <LayoutDashboard size={16} className="text-blue-500" />
          </div>
          <div className="text-2xl font-extrabold text-slate-800 dark:text-slate-100 mt-2">
            {tasks.length}
          </div>
          <span className="text-[11px] text-emerald-500 font-medium">Tất cả dự án hoạt động</span>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs">
            <span>Đang thực hiện</span>
            <TrendingUp size={16} className="text-amber-500" />
          </div>
          <div className="text-2xl font-extrabold text-amber-600 dark:text-amber-400 mt-2">
            {inProgressCount}
          </div>
          <span className="text-[11px] text-slate-400 font-medium">Đang chạy tiến độ</span>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs">
            <span>Đã hoàn thành</span>
            <CheckCircle2 size={16} className="text-emerald-500" />
          </div>
          <div className="text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-2">
            {completedCount}
          </div>
          <span className="text-[11px] text-emerald-500 font-medium">Đạt nghiệm thu</span>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs">
            <span>Tổng giờ OT</span>
            <Clock size={16} className="text-rose-500" />
          </div>
          <div className="text-2xl font-extrabold text-rose-600 dark:text-rose-400 mt-2">
            +{totalOtHours}h
          </div>
          <span className="text-[11px] text-rose-500 font-medium">Làm thêm giờ</span>
        </div>
      </div>

      {/* Projects Overview */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-3">
        <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">
          Danh mục Dự án trọng điểm
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {projects.map((proj) => (
            <div
              key={proj.id}
              className="p-3 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 flex items-center justify-between"
            >
              <div>
                <span className="text-xs font-bold text-blue-600">{proj.key}</span>
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 mt-0.5">
                  {proj.name}
                </p>
              </div>
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 font-semibold">
                {tasks.filter((t) => t.projectId === proj.id).length} tasks
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export const MessagesView: React.FC = () => (
  <div className="flex-1 p-6 flex flex-col items-center justify-center text-slate-400">
    <MessageSquare size={48} className="text-blue-500/60 mb-3" />
    <h2 className="text-base font-bold text-slate-700 dark:text-slate-200">
      Kênh trao đổi Dự án (APEX Chat)
    </h2>
    <p className="text-xs text-slate-400 mt-1 max-w-sm text-center">
      Tin nhắn trực tiếp, bình luận theo nhiệm vụ và tệp đính kèm Revit Family thời gian thực.
    </p>
  </div>
);

export const TimeSheetView: React.FC = () => (
  <div className="flex-1 p-6 flex flex-col items-center justify-center text-slate-400">
    <Clock size={48} className="text-amber-500/60 mb-3" />
    <h2 className="text-base font-bold text-slate-700 dark:text-slate-200">
      Bảng Chấm Công & Báo Cáo Giờ (TimeSheet)
    </h2>
    <p className="text-xs text-slate-400 mt-1 max-w-sm text-center">
      Đồng bộ nhật ký làm việc, giờ thực tế (Hours Planned vs Hours Complete) và thống kê Overtime.
    </p>
  </div>
);

export const LeaveView: React.FC = () => (
  <div className="flex-1 p-6 flex flex-col items-center justify-center text-slate-400">
    <CalendarOff size={48} className="text-purple-500/60 mb-3" />
    <h2 className="text-base font-bold text-slate-700 dark:text-slate-200">
      Quản lý Nghỉ phép (Leave Management)
    </h2>
    <p className="text-xs text-slate-400 mt-1 max-w-sm text-center">
      Đăng ký nghỉ phép, xem phép tồn năm và quy trình duyệt tự động theo cấp quản lý.
    </p>
  </div>
);

export const SettingsView: React.FC = () => {
  const { isDarkMode, toggleDarkMode, isRealtimeConnected, setIsRealtimeConnected } = useAppStore();

  return (
    <div className="flex-1 p-6 overflow-y-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-black text-slate-800 dark:text-slate-100">Cài đặt Hệ thống</h1>
        <p className="text-xs text-slate-400 mt-1">Cấu hình kết nối, giao diện và tài khoản</p>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-sm">
        <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider">
          Giao diện người dùng
        </h3>
        <div className="flex items-center justify-between">
          <div>
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Chế độ nền tối (Dark Mode)
            </span>
            <p className="text-[11px] text-slate-400">
              Tối ưu thị giác khi làm việc ban đêm hoặc vẽ bản vẽ kỹ thuật
            </p>
          </div>
          <button
            onClick={toggleDarkMode}
            className={`w-11 h-6 flex items-center rounded-full p-1 transition-colors ${
              isDarkMode ? 'bg-blue-600 justify-end' : 'bg-slate-300 justify-start'
            }`}
          >
            <div className="bg-white w-4 h-4 rounded-full shadow-md" />
          </button>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-sm">
        <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider">
          Kết nối Supabase Realtime
        </h3>
        <div className="flex items-center justify-between">
          <div>
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Trạng thái kênh WebSocket
            </span>
            <p className="text-[11px] text-slate-400">
              {isRealtimeConnected ? 'Đang kết nối Realtime PostgREST' : 'Mô phỏng ngắt kết nối'}
            </p>
          </div>
          <button
            onClick={() => setIsRealtimeConnected(!isRealtimeConnected)}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
              isRealtimeConnected
                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                : 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
            }`}
          >
            {isRealtimeConnected ? 'Đang Trực Tuyến' : 'Ngoại Tuyến'}
          </button>
        </div>
      </div>
    </div>
  );
};
