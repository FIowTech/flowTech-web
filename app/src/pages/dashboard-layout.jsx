import { Sidebar } from "@/components/dashboard/sidebar";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { ListIcon } from "@phosphor-icons/react";
import { Outlet } from "react-router";

export default function DashboardLayout() {
  return (
    <div className="w-full min-h-dvh bg-background-dark">
      <header className="sticky top-0 z-40 border-b border-border bg-background-dark/95 px-3 py-2 backdrop-blur md:hidden">
        <div className="mx-auto flex w-full max-w-[1600px] items-center justify-between">
          <span className="text-sm font-semibold">FlowTech</span>

          <Sheet>
            <SheetTrigger
              render={
                <Button type="button" variant="outline" size="icon-sm">
                  <ListIcon />
                  <span className="sr-only">Abrir menu</span>
                </Button>
              }
            />
            <SheetContent side="left" className="w-[88vw] max-w-sm p-0">
              <SheetHeader className="sr-only">
                <SheetTitle>Menu principal</SheetTitle>
              </SheetHeader>
              <Sidebar mobile />
            </SheetContent>
          </Sheet>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-[1600px] gap-2">
        <Sidebar />

        {/* Conteúdo Principal */}
        <main className="w-full min-w-0 flex flex-col p-3 sm:p-4 lg:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
