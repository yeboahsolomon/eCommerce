"use client";

import React from 'react';
import { useNow } from '@/lib/client-hooks';
import { Sun,Moon,Sunrise } from 'lucide-react';

function greetingFor(hour: number): { text: string; icon: React.ReactNode } {
  if (hour >= 5 && hour < 12) {
    return { text: 'Good Morning, Drobo!', icon: <Sunrise className="h-4 w-4 text-orange-500" /> };
  }
  if (hour >= 12 && hour < 17) {
    return { text: 'Good Afternoon!', icon: <Sun className="h-4 w-4 text-yellow-500" /> };
  }
  return { text: 'Good Evening!', icon: <Moon className="h-4 w-4 text-blue-500" /> };
}

export default function Greeting() {
  // The visitor's local time: null on the server, refreshed every minute.
  const now = useNow(60_000);
  if (now === null) return null;

  const { text: greeting, icon } = greetingFor(new Date(now).getHours());


  return (
    <div className="flex items-center gap-2 text-sm font-medium text-slate-700 bg-white/90 backdrop-blur-sm py-1.5 px-3 rounded-full shadow-sm w-fit mb-3 animate-in fade-in slide-in-from-bottom-2 duration-500 border border-slate-100">
      {icon}
      <span>{greeting}</span>
    </div>
  );
}
