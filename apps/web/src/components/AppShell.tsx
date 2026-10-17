import React, { useState, useEffect } from "react";
import { useLocation } from "react-router-dom";
import { Menu, X } from "lucide-react";
import { ProjectSidebar } from "./ProjectSidebar";
import { CommandPalette } from "./CommandPalette";
import { ToastStack } from "./ToastStack";

export interface AppShellProps {
  children: React.ReactNode;
  hideSidebar?: boolean;
}

export const AppShell: React.FC<AppShellProps> = ({ children, hideSidebar = false }) => {
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);

  // Close mobile drawer on route navigation
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname, location.hash]);

  // Global Cmd+K / Ctrl+K shortcut for CommandPalette
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  return (
    <div className="h-screen w-full bg-[#111310] text-[#EDEBE6] flex overflow-hidden font-sans select-none selection:bg-[#D2F832] selection:text-[#111310]">
      {/* Desktop Global Sidebar */}
      {!hideSidebar && (
        <div className="hidden md:flex h-full shrink-0">
          <ProjectSidebar />
        </div>
      )}

      {/* Mobile Slide-out Drawer */}
      {mobileMenuOpen && !hideSidebar && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-xs transition-opacity"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-[240px] max-w-[80vw] h-full flex flex-col bg-[#111310] shadow-2xl">
            <div className="absolute top-3 right-3 z-20">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-lg text-[#8C887E] hover:text-white hover:bg-[#1A1D18]"
                aria-label="Close menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <ProjectSidebar />
          </div>
        </div>
      )}

      {/* Mobile Hamburger Floating Button */}
      {!hideSidebar && (
        <div className="fixed top-3 left-3 z-40 md:hidden">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="p-2 rounded-xl bg-[#111310]/90 border border-[#20221B] text-[#EDEBE6] shadow-md hover:bg-[#1A1D18]"
            aria-label="Open navigation menu"
          >
            <Menu className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main Canvas Area */}
      <main className="flex-1 min-w-0 h-full overflow-hidden flex flex-col relative bg-[#F5F1E8]">
        {children}
      </main>

      {/* Global Command Palette */}
      <CommandPalette
        isOpen={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
      />

      {/* Global Toast Stack */}
      <ToastStack />
    </div>
  );
};

export default AppShell;
