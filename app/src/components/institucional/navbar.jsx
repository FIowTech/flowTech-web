import { ArrowRightIcon } from "@phosphor-icons/react";
import { ListIcon } from "@phosphor-icons/react";
import { Link } from "react-router";
import { Button } from "../ui/button";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "../ui/sheet";

export function Navbar() {
  const navitems = [
    { text: "Nossa Missão", href: "#nossa_missao" },
    { text: "Nossa Solução", href: "#nossa_solucao" },
    { text: "Recursos", href: "#recursos" },
  ];

  return (
    <header className="sticky top-0 z-20 flex items-center justify-between border-b bg-background px-4 py-3 sm:px-6 md:px-10 lg:px-16">
      <span className="text-lg font-bold tracking-tight text-ink">
        FlowTech
      </span>

      <nav className="hidden items-center gap-1 sm:gap-2 md:flex">
        {navitems.map((item) => (
          <NavItem
            key={item.href}
            href={item.href}
            text={item.text}
          />
        ))}
      </nav>

      <Link to="/login" className="hidden md:block">
        <Button className="hover:gap-2 hover:cursor-pointer">
          Ver plataforma
          <ArrowRightIcon size={16} weight="bold" />
        </Button>
      </Link>

      <Sheet>
        <SheetTrigger
          render={
            <Button type="button" variant="outline" size="icon-sm" className="md:hidden">
              <ListIcon />
              <span className="sr-only">Abrir menu</span>
            </Button>
          }
        />

        <SheetContent side="right" className="w-[88vw] max-w-sm p-0">
          <SheetHeader className="border-b border-border px-4 py-3 text-left">
            <SheetTitle>Menu</SheetTitle>
          </SheetHeader>

          <nav className="flex flex-col gap-1 p-4">
            {navitems.map((item) => (
              <SheetClose
                key={item.href}
                render={
                  <a
                    href={item.href}
                    className="rounded-md px-3 py-2 text-sm font-medium transition-all hover:bg-primary hover:text-primary-foreground"
                  >
                    {item.text}
                  </a>
                }
              />
            ))}
          </nav>

          <div className="border-t border-border p-4">
            <SheetClose
              render={
                <Link to="/login" className="block">
                  <Button className="w-full justify-between">
                    Ver plataforma
                    <ArrowRightIcon size={16} weight="bold" />
                  </Button>
                </Link>
              }
            />
          </div>
        </SheetContent>
      </Sheet>
    </header>
  );
}

function NavItem({ href, text }) {
  return (
    <a
      href={href}
      className="rounded-sm bg-transparent px-2 py-2 text-sm transition-all hover:bg-primary hover:text-primary-foreground"
    >
      <p>{text}</p>
    </a>
  );
}
