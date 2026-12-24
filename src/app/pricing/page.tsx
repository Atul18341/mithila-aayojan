// src/app/pricing/page.tsx
'use client';

import React from 'react';
import PricingSection from '@/components/PricingSection';

export default function PricingPage() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 py-12 px-4 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="max-w-7xl mx-auto text-center mb-16">
        <span className="inline-block py-1 px-3 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-black uppercase tracking-widest mb-4">
          Mithila Aayojan • Pricing & Services
        </span>
        <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-slate-900 mb-4">
          Simple, Honest Pricing for Local Events
        </h1>
        <p className="max-w-2xl mx-auto text-slate-600 text-base sm:text-lg">
          Every plan includes the core platform. Choose a package by event size, and add paid on-site staffing only if you need it.
        </p>
      </div>

      {/* Reusable Pricing Section Component */}
      <PricingSection />
    </div>
  );
}