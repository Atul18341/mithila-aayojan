// src/components/PricingSection.tsx
'use client';

import React, { useState } from 'react';
import { CheckCircle, Zap, ArrowRight, Layers, Plus } from 'lucide-react';

export default function PricingSection() {
  const [selectedCityType, setSelectedCityType] = useState<'incity' | 'outside'>('incity');

  const universalFeatures = [
    'Works smoothly even without internet at venue',
    'Supports multiple competitions & age groups',
    'Instant digital QR passes for participants',
    'Online UPI & card payments via Cashfree',
    'Spot registration counter with cash support',
    'Auto-syncs all data safely to the cloud'
  ];

  return (
    <div>
      {/* Global City Toggle */}
      <div className="text-center mb-12">
        <div className="inline-flex bg-white p-1.5 rounded-2xl border border-slate-200 shadow-sm gap-2">
          <button
            onClick={() => setSelectedCityType('incity')}
            className={`py-2 px-4 rounded-xl text-xs font-bold transition-all ${selectedCityType === 'incity' ? 'bg-emerald-600 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
          >
            In-City (Madhubani Urban)
          </button>
          <button
            onClick={() => setSelectedCityType('outside')}
            className={`py-2 px-4 rounded-xl text-xs font-bold transition-all ${selectedCityType === 'outside' ? 'bg-emerald-600 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
          >
            Outside-City (Rural Blocks)
          </button>
        </div>
      </div>

      {/* Software Licensing Tiers with Integrated Add-Ons */}
      <div className="max-w-7xl mx-auto mb-12">
        <h2 className="text-2xl font-bold text-slate-900 mb-8 text-center sm:text-left flex items-center gap-2">
          <Zap className="text-emerald-600" size={24} />
          Event Software Packages & Add-Ons (Per Event)
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {/* Micro Tier (₹599) */}
          <div className="bg-white border border-slate-200 rounded-3xl p-6 flex flex-col justify-between hover:border-emerald-500/50 shadow-sm transition-all">
            <div>
              <div className="flex justify-between items-center mb-4">
                <h3 className="text-lg font-bold text-slate-900">Micro Tier</h3>
                <span className="text-[10px] font-bold uppercase bg-slate-100 text-slate-700 py-1 px-2.5 rounded-full">Starter</span>
              </div>
              <p className="text-slate-500 text-xs mb-4">Perfect for single school functions and local community workshops.</p>
              <div className="mb-6">
                <span className="text-3xl font-extrabold text-slate-900">₹599</span>
                <span className="text-slate-500 text-xs"> / event</span>
                <span className="block text-[11px] text-emerald-700 font-medium mt-0.5">+18% GST (Total: ₹707)</span>
              </div>
              <div className="mb-6 bg-slate-50 border border-slate-200 rounded-2xl p-4">
                <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 block mb-1 flex items-center gap-1.5">
                  <Layers size={14} /> Maximum Crowd
                </span>
                <p className="text-sm font-semibold text-slate-900">Up to 300 Participants</p>
              </div>

              {/* Integrated Features Box */}
              <div className="space-y-2 mb-6 bg-slate-50 p-4 rounded-2xl border border-slate-200">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-2">Everything Included:</span>
                {universalFeatures.map((feat, i) => (
                  <div key={i} className="flex items-center gap-2 text-xs text-slate-700">
                    <CheckCircle size={14} className="text-emerald-600 shrink-0" />
                    <span>{feat}</span>
                  </div>
                ))}
                
                {/* Add-on inclusion box inside features */}
                <div className="mt-3 pt-3 border-t border-slate-200">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 block mb-1 flex items-center gap-1">
                    <Plus size={12} /> Optional Helper Add-On
                  </span>
                  <p className="text-[11px] text-slate-600 font-medium">
                    {selectedCityType === 'incity' ? '₹699–₹799 (4–6 hrs) · ₹899–₹999 (8–10 hrs)' : '₹899–₹1,099 (4–6 hrs) · ₹1,199–₹1,399 (8–10 hrs)'} / helper
                  </p>
                  <p className="text-[10px] text-slate-500 mt-1">Applicable GST, if any, is shown transparently in the final quote/invoice based on the service's tax treatment.</p>
                </div>
              </div>
            </div>
            <a href="/register?tier=micro" className="w-full py-2.5 px-4 bg-slate-100 hover:bg-emerald-600 hover:text-white text-slate-800 text-xs font-bold rounded-xl transition-all text-center flex items-center justify-center gap-2">
              Select Micro <ArrowRight size={14} />
            </a>
          </div>

          {/* Standard Tier (₹999) */}
          <div className="bg-white border-2 border-emerald-500 rounded-3xl p-6 flex flex-col justify-between relative shadow-lg shadow-emerald-900/5">
            <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 bg-emerald-600 text-white text-[10px] font-black uppercase tracking-widest py-1 px-3 rounded-full shadow-sm">
              Most Popular
            </div>
            <div>
              <div className="flex justify-between items-center mb-4">
                <h3 className="text-lg font-bold text-slate-900">Standard Tier</h3>
                <span className="text-[10px] font-bold uppercase bg-emerald-50 text-emerald-700 py-1 px-2.5 rounded-full">Growth</span>
              </div>
              <p className="text-slate-500 text-xs mb-4">Great for coaching institute annual days and multi-competition festivals.</p>
              <div className="mb-6">
                <span className="text-3xl font-extrabold text-slate-900">₹999</span>
                <span className="text-slate-500 text-xs"> / event</span>
                <span className="block text-[11px] text-emerald-700 font-medium mt-0.5">+18% GST (Total: ₹1,179)</span>
              </div>
              <div className="mb-6 bg-emerald-50/50 border border-emerald-200 rounded-2xl p-4">
                <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 block mb-1 flex items-center gap-1.5">
                  <Layers size={14} /> Maximum Crowd
                </span>
                <p className="text-sm font-semibold text-slate-900">Up to 500 Participants</p>
              </div>

              {/* Integrated Features Box */}
              <div className="space-y-2 mb-6 bg-emerald-50/30 p-4 rounded-2xl border border-emerald-200">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-2">Everything Included:</span>
                {universalFeatures.map((feat, i) => (
                  <div key={i} className="flex items-center gap-2 text-xs text-slate-700">
                    <CheckCircle size={14} className="text-emerald-600 shrink-0" />
                    <span>{feat}</span>
                  </div>
                ))}
                
                {/* Add-on inclusion box inside features */}
                <div className="mt-3 pt-3 border-t border-emerald-200">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 block mb-1 flex items-center gap-1">
                    <Plus size={12} /> Optional Helper Add-On
                  </span>
                  <p className="text-[11px] text-slate-700 font-medium">
                    {selectedCityType === 'incity' ? '₹699–₹799 (4–6 hrs) · ₹899–₹999 (8–10 hrs)' : '₹899–₹1,099 (4–6 hrs) · ₹1,199–₹1,399 (8–10 hrs)'} / helper
                  </p>
                  <p className="text-[10px] text-slate-500 mt-1">Applicable GST, if any, is shown transparently in the final quote/invoice based on the service's tax treatment.</p>
                </div>
              </div>
            </div>
            <a href="/register?tier=standard" className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl transition-all text-center flex items-center justify-center gap-2 shadow-sm">
              Select Standard <ArrowRight size={14} />
            </a>
          </div>

          {/* Pro Tier (₹1999) */}
          <div className="bg-white border border-slate-200 rounded-3xl p-6 flex flex-col justify-between hover:border-emerald-500/50 shadow-sm transition-all">
            <div>
              <div className="flex justify-between items-center mb-4">
                <h3 className="text-lg font-bold text-slate-900">Pro Tier</h3>
                <span className="text-[10px] font-bold uppercase bg-slate-100 text-slate-700 py-1 px-2.5 rounded-full">Scale</span>
              </div>
              <p className="text-slate-500 text-xs mb-4">Designed for talent search exams and regional district competitions.</p>
              <div className="mb-6">
                <span className="text-3xl font-extrabold text-slate-900">₹1,999</span>
                <span className="text-slate-500 text-xs"> / event</span>
                <span className="block text-[11px] text-emerald-700 font-medium mt-0.5">+18% GST (Total: ₹2,359)</span>
              </div>
              <div className="mb-6 bg-slate-50 border border-slate-200 rounded-2xl p-4">
                <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 block mb-1 flex items-center gap-1.5">
                  <Layers size={14} /> Maximum Crowd
                </span>
                <p className="text-sm font-semibold text-slate-900">Up to 1,000 Participants</p>
              </div>

              {/* Integrated Features Box */}
              <div className="space-y-2 mb-6 bg-slate-50 p-4 rounded-2xl border border-slate-200">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-2">Everything Included:</span>
                {universalFeatures.map((feat, i) => (
                  <div key={i} className="flex items-center gap-2 text-xs text-slate-700">
                    <CheckCircle size={14} className="text-emerald-600 shrink-0" />
                    <span>{feat}</span>
                  </div>
                ))}
                
                {/* Add-on inclusion box inside features */}
                <div className="mt-3 pt-3 border-t border-slate-200">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 block mb-1 flex items-center gap-1">
                    <Plus size={12} /> Optional Helper Add-On
                  </span>
                  <p className="text-[11px] text-slate-600 font-medium">
                    {selectedCityType === 'incity' ? '₹699–₹799 (4–6 hrs) · ₹899–₹999 (8–10 hrs)' : '₹899–₹1,099 (4–6 hrs) · ₹1,199–₹1,399 (8–10 hrs)'} / helper
                  </p>
                  <p className="text-[10px] text-slate-500 mt-1">Applicable GST, if any, is shown transparently in the final quote/invoice based on the service's tax treatment.</p>
                </div>
              </div>
            </div>
            <a href="/register?tier=pro" className="w-full py-2.5 px-4 bg-slate-100 hover:bg-emerald-600 hover:text-white text-slate-800 text-xs font-bold rounded-xl transition-all text-center flex items-center justify-center gap-2">
              Select Pro <ArrowRight size={14} />
            </a>
          </div>

          {/* Enterprise Tier (Contact Sales) */}
          <div className="bg-white border border-slate-200 rounded-3xl p-6 flex flex-col justify-between hover:border-emerald-500/50 shadow-sm transition-all">
            <div>
              <div className="flex justify-between items-center mb-4">
                <h3 className="text-lg font-bold text-slate-900">Enterprise</h3>
                <span className="text-[10px] font-bold uppercase bg-slate-100 text-slate-700 py-1 px-2.5 rounded-full">Custom</span>
              </div>
              <p className="text-slate-500 text-xs mb-4">For large public festivals and multi-day cultural events.</p>
              <div className="mb-6">
                <span className="text-2xl font-extrabold text-slate-900">Contact Sales</span>
                <span className="text-slate-500 text-xs block">Custom Work Order</span>
                <span className="block text-[11px] text-emerald-700 font-medium mt-0.5">GST as per contract</span>
              </div>
              <div className="mb-6 bg-slate-50 border border-slate-200 rounded-2xl p-4">
                <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 block mb-1 flex items-center gap-1.5">
                  <Layers size={14} /> Maximum Crowd
                </span>
                <p className="text-sm font-semibold text-slate-900">1,000+ Participants</p>
              </div>

              {/* Integrated Features Box */}
              <div className="space-y-2 mb-6 bg-slate-50 p-4 rounded-2xl border border-slate-200">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-2">Everything Included:</span>
                {universalFeatures.map((feat, i) => (
                  <div key={i} className="flex items-center gap-2 text-xs text-slate-700">
                    <CheckCircle size={14} className="text-emerald-600 shrink-0" />
                    <span>{feat}</span>
                  </div>
                ))}
                
                {/* Add-on inclusion box inside features */}
                <div className="mt-3 pt-3 border-t border-slate-200">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 block mb-1 flex items-center gap-1">
                    <Plus size={12} /> Optional Helper Add-On
                  </span>
                  <p className="text-[11px] text-emerald-700 font-semibold">
                    Multi-gate scanning network & supervisor included as agreed in the Enterprise work order. On-site support scope and applicable taxes are confirmed in the quote.
                  </p>
                </div>
              </div>
            </div>
            <a href="/contact" className="w-full py-2.5 px-4 bg-slate-100 hover:bg-emerald-600 hover:text-white text-slate-800 text-xs font-bold rounded-xl transition-all text-center flex items-center justify-center gap-2">
              Contact Sales <ArrowRight size={14} />
            </a>
          </div>
        </div>

        {/* Training and staffing policy */}
        <section className="mt-10 bg-white border border-slate-200 rounded-3xl p-6 sm:p-8">
          <div className="max-w-4xl mx-auto">
            <span className="text-[10px] font-black uppercase tracking-widest text-emerald-700">Training & On-site Support</span>
            <h2 className="text-2xl font-bold text-slate-900 mt-2 mb-3">Bring your own staff. We’ll help them get started.</h2>
            <p className="text-sm text-slate-600 mb-6">Basic software training is free when the event organizer provides their own staff member. This keeps event costs lower while ensuring your team knows how to use Mithila Aayojan.</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="rounded-2xl bg-emerald-50 p-4">
                <CheckCircle className="text-emerald-600 mb-2" size={18} />
                <h3 className="text-sm font-bold text-slate-900 mb-1">Free basic training</h3>
                <p className="text-xs text-slate-600">One scheduled remote training session for organizer-provided staff.</p>
              </div>
              <div className="rounded-2xl bg-slate-50 p-4">
                <CheckCircle className="text-emerald-600 mb-2" size={18} />
                <h3 className="text-sm font-bold text-slate-900 mb-1">Guides included</h3>
                <p className="text-xs text-slate-600">Training instructions and user guidance at no extra cost.</p>
              </div>
              <div className="rounded-2xl bg-slate-50 p-4">
                <Plus className="text-emerald-600 mb-2" size={18} />
                <h3 className="text-sm font-bold text-slate-900 mb-1">Optional paid staffing</h3>
                <p className="text-xs text-slate-600">If LYSS Technology supplies a helper, the applicable shift and location-based fee applies.</p>
              </div>
              <div className="rounded-2xl bg-slate-50 p-4">
                <Plus className="text-emerald-600 mb-2" size={18} />
                <h3 className="text-sm font-bold text-slate-900 mb-1">On-site support</h3>
                <p className="text-xs text-slate-600">Additional on-site training or operational support is quoted separately, or agreed in an Enterprise work order.</p>
              </div>
            </div>
            <p className="text-[11px] text-slate-500 mt-5">Helper prices are indicative starting ranges, not a final quote. Confirm shift duration, travel/meals, staffing scope, and applicable GST before booking. Software GST and helper-service GST are itemized according to the applicable tax treatment; the final quote shows the total payable amount.</p>
          </div>
        </section>
      </div>
    </div>
  );
}