import React, { useState, useEffect } from "react";
import { useLocation } from "react-router-dom";
import { Menu, X } from "lucide-react";
import { ProjectSidebar } from "./ProjectSidebar";
import { CommandPalette } from "./CommandPalette";
import { ToastStack } from "./ToastStack";
import { StudioDialog } from "./StudioDialog";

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

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const resized = () => { if (window.innerWidth >= 768) setMobileMenuOpen(false); };
    window.addEventListener("resize", resized);
    return () => window.removeEventListener("resize", resized);
  }, [mobileMenuOpen]);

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
    <div className="studio-shell h-screen w-full bg-studio-paper text-studio-ink flex overflow-hidden font-sans selection:bg-studio-yellow selection:text-studio-ink">
      {/* Desktop Global Sidebar */}
      {!hideSidebar && (
        <div className="hidden md:flex h-full shrink-0">
          <ProjectSidebar />
        </div>
      )}

      {/* Mobile Slide-out Drawer */}
      {mobileMenuOpen && !hideSidebar && (
        <StudioDialog label="Navigation" className="studio-mobile-navigation" onClose={() => setMobileMenuOpen(false)}>
          <div
            className="mobile-navigation-backdrop"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="mobile-navigation-panel relative z-10 w-[240px] max-w-[80vw] h-full flex flex-col bg-studio-paper shadow-2xl">
            <div className="absolute top-3 right-3 z-20">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 rounded-lg bg-studio-paper text-studio-ink border border-studio-line"
                aria-label="Close menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <ProjectSidebar mobile />
          </div>
        </StudioDialog>
      )}

      {/* Mobile Hamburger Floating Button */}
      {!hideSidebar && (
        <div className="fixed top-3 left-3 z-40 md:hidden">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="p-2 rounded-xl bg-studio-paper/90 border border-studio-line text-studio-ink shadow-md hover:bg-studio-paper"
            aria-label="Open navigation menu"
          >
            <Menu className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main Canvas Area */}
      <main className="studio-main flex-1 min-w-0 h-full overflow-hidden flex flex-col relative bg-studio-paper">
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
