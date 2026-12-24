// src/app/page.tsx
import Image from "next/image";
import type { Metadata } from "next";
import Navbar from "@/components/Navbar";
import Hero from "@/components/Hero";
import Features from "@/components/Features";
import Solutions from "@/components/Solutions";
import TrustSeals from "@/components/TrustSeals";
import Halal from "@/components/Halal";
import PricingSection from "@/components/PricingSection";
import CTA from "@/components/CTA";

export const metadata: Metadata = {
  title: "Mithila Aayojan",
  description: "Smart Event Management Platform by LYSS Technology",
};

export default function Home() {
  return (
      <main className="bg-slate-50 min-h-screen">
        <Navbar />
        <Hero />
        <Features />
        <Solutions />
        <TrustSeals />
        <Halal />
        
        {/* Embedded Pricing Section for Immediate Trust & Transparency */}
        <section className="py-16 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
          <div className="text-center mb-12">
            <h2 className="text-3xl sm:text-4xl font-extrabold text-slate-900 mb-3">
              Transparent Pricing, No Hidden Fees
            </h2>
            <p className="text-slate-600 text-base max-w-xl mx-auto">
              Choose your event size and get full access to all features instantly.
            </p>
          </div>
          <PricingSection />
        </section>

        <CTA />
      </main>
  );
}