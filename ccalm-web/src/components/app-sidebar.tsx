import * as React from "react";
import { Link, useLocation } from "react-router-dom";
import {
  BarChart3,
  BookOpen,
  CalendarCheck2,
  CalendarDays,
  ChevronRightIcon,
  LayoutDashboard,
  Package,
  ShieldCheck,
  Smile,
  Sprout,
  Users,
  Wallet,
} from "lucide-react";

import { NavUser } from "@/components/nav-user";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { appointmentsNavItem } from "@/config/appointments-nav";
import { attendanceNavItemsFor } from "@/config/attendance-nav";
import { implantSubNavItems } from "@/config/implant-nav";
import { materialsSubNavItems } from "@/config/materials-nav";
import { orthodonticsNavItem } from "@/config/orthodontics-nav";
import { patientsSubNavItems } from "@/config/patients-nav";
import { reportsSubNavItems } from "@/config/reports-nav";
import { salaryNavItem } from "@/config/salary-nav";
import { warehouseNavItem } from "@/config/warehouse-nav";
import { workbenchNavItem } from "@/config/workbench-nav";
import { ROUTES } from "@/config/routes";
import { can } from "@/lib/permissions";
import { useAuth } from "@/lib/use-auth";

function subPathActive(pathname: string, url: string) {
  return url === "/"
    ? pathname === "/"
    : pathname === url || pathname.startsWith(`${url}/`);
}

function SidebarNavCollapsible({
  title,
  icon: Icon,
  items,
  activePath,
  onNavClick,
}: {
  title: string;
  icon: typeof CalendarCheck2;
  items: { title: string; url: string }[];
  activePath: string;
  onNavClick: (url: string) => void;
}) {
  const active = React.useMemo(
    () => items.some((sub) => subPathActive(activePath, sub.url)),
    [activePath, items],
  );
  const [open, setOpen] = React.useState(true);
  React.useEffect(() => {
    if (active) setOpen(true);
  }, [active]);
  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className="group/collapsible"
      render={<SidebarMenuItem />}
    >
      <CollapsibleTrigger
        render={<SidebarMenuButton className="font-medium" tooltip={title} />}
      >
        <Icon className="shrink-0" />
        <span>{title}</span>
        <ChevronRightIcon className="ml-auto size-4 shrink-0 transition-transform duration-200 group-data-open/collapsible:rotate-90" />
      </CollapsibleTrigger>
      {items.length ? (
        <CollapsibleContent>
          <SidebarMenuSub className="border-l-0">
            {items.map((subItem) => (
              <SidebarMenuSubItem key={subItem.title}>
                <SidebarMenuSubButton
                  isActive={subPathActive(activePath, subItem.url)}
                  render={
                    <Link
                      to={subItem.url}
                      onClick={() => onNavClick(subItem.url)}
                    />
                  }
                >
                  {subItem.title}
                </SidebarMenuSubButton>
              </SidebarMenuSubItem>
            ))}
          </SidebarMenuSub>
        </CollapsibleContent>
      ) : null}
    </Collapsible>
  );
}

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  const { pathname } = useLocation();
  const { setOpenMobile } = useSidebar();
  const { me, setMe } = useAuth();
  const [pendingPath, setPendingPath] = React.useState<string | null>(null);

  React.useEffect(() => {
    setPendingPath(null);
  }, [pathname]);

  const activePath = pendingPath ?? pathname;

  function onNavClick(url: string) {
    setPendingPath(url);
    setOpenMobile(false);
  }

  const navMain: {
    title: string;
    icon: typeof CalendarCheck2;
    items: { title: string; url: string }[];
  }[] = [
    { title: "患者", icon: Users, items: patientsSubNavItems },
    {
      title: "考勤",
      icon: CalendarCheck2,
      items: attendanceNavItemsFor(me),
    },
    { title: "种植", icon: Sprout, items: implantSubNavItems },
  ];

  const orthodonticsLink = orthodonticsNavItem;
  const warehouseLink = warehouseNavItem;

  return (
    <Sidebar {...props}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" render={<Link to={ROUTES.home} />}>
              <div className="flex aspect-square size-8 items-center justify-center rounded-lg">
                <img
                  src="/lucide-logo-light.svg"
                  alt=""
                  className="size-8 dark:hidden"
                />
                <img
                  src="/lucide-logo-dark.svg"
                  alt=""
                  className="hidden size-8 dark:block"
                />
              </div>
              <div className="min-w-0 leading-none">
                <span className="block truncate font-medium whitespace-nowrap">
                  CCALM
                </span>
              </div>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarMenu>
            {[
              { link: workbenchNavItem, icon: LayoutDashboard },
              { link: appointmentsNavItem, icon: CalendarDays },
            ].map(({ link, icon: Icon }) => (
              <SidebarMenuItem key={link.url}>
                <SidebarMenuButton
                  className="font-medium"
                  isActive={subPathActive(activePath, link.url)}
                  render={
                    <Link to={link.url} onClick={() => onNavClick(link.url)} />
                  }
                  tooltip={link.title}
                >
                  <Icon className="shrink-0" />
                  <span>{link.title}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ))}
            {navMain.map((item) => (
              <SidebarNavCollapsible
                key={item.title}
                title={item.title}
                icon={item.icon}
                items={item.items}
                activePath={activePath}
                onNavClick={onNavClick}
              />
            ))}
            <SidebarMenuItem>
              <SidebarMenuButton
                className="font-medium"
                isActive={subPathActive(activePath, orthodonticsLink.url)}
                render={
                  <Link
                    to={orthodonticsLink.url}
                    onClick={() => onNavClick(orthodonticsLink.url)}
                  />
                }
                tooltip={orthodonticsLink.title}
              >
                <Smile className="shrink-0" />
                <span>{orthodonticsLink.title}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton
                className="font-medium"
                isActive={subPathActive(activePath, warehouseLink.url)}
                render={
                  <Link
                    to={warehouseLink.url}
                    onClick={() => onNavClick(warehouseLink.url)}
                  />
                }
                tooltip={warehouseLink.title}
              >
                <Package className="shrink-0" />
                <span>{warehouseLink.title}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
            <SidebarNavCollapsible
              title="资料"
              icon={BookOpen}
              items={materialsSubNavItems}
              activePath={activePath}
              onNavClick={onNavClick}
            />
            {can(me, "report.view") ? (
              <SidebarNavCollapsible
                title="报表"
                icon={BarChart3}
                items={reportsSubNavItems}
                activePath={activePath}
                onNavClick={onNavClick}
              />
            ) : null}
            {can(me, "staff.manage") ? (
              <SidebarMenuItem>
                <SidebarMenuButton
                  className="font-medium"
                  isActive={subPathActive(activePath, ROUTES.staff.root)}
                  render={
                    <Link
                      to={ROUTES.staff.root}
                      onClick={() => onNavClick(ROUTES.staff.root)}
                    />
                  }
                  tooltip="人员管理"
                >
                  <ShieldCheck className="shrink-0" />
                  <span>人员管理</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ) : null}
            {can(me, "salary.view") ? (
              <SidebarMenuItem>
                <SidebarMenuButton
                  className="font-medium"
                  isActive={subPathActive(activePath, salaryNavItem.url)}
                  render={
                    <Link
                      to={salaryNavItem.url}
                      onClick={() => onNavClick(salaryNavItem.url)}
                    />
                  }
                  tooltip={salaryNavItem.title}
                >
                  <Wallet className="shrink-0" />
                  <span>{salaryNavItem.title}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ) : null}
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <NavUser
              variant="sidebar"
              user={{
                id: me?.id ?? "",
                name: me?.displayName ?? "用户",
                username: me?.username,
                avatar: me?.avatarUrl ?? "",
              }}
              onAvatarUpdated={(avatarUrl) => {
                setMe((current) =>
                  current ? { ...current, avatarUrl } : current,
                );
              }}
            />
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
