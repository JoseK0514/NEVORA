"use client";

import { useContext, useOptimistic, useTransition } from "react";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { RouteLoadingLine } from "./route-loading-line";
import { CaretDownIcon, MapPinIcon } from "@phosphor-icons/react/ssr";
import { ActionMenu } from "./action-menu";
import { NavigationLink } from "./navigation-link";

export function ScheduleLocationMenu({ id, label, name, choices, band = false }: {
  id: string; label: string; name: string; band?: boolean;
  choices: { name: string; href: string; selected: boolean }[];
}) {
  const router = useContext(AppRouterContext);
  const [pending, transition] = useTransition();
  const [shown, select] = useOptimistic(name);
  return <ActionMenu id={id} label={label} title={label} ariaLabel={`${label}: ${shown}`}
    triggerClassName={band ? "b-btn b-btn--glass" : "c-select-btn c-sched-loc"}
    triggerContent={<>{band && <MapPinIcon size={15} weight="bold" aria-hidden="true" />}{shown}
      {pending ? <span role="status"><span className="schedule-location-pending" aria-hidden="true" /><RouteLoadingLine label="schedule" /></span>
        : <CaretDownIcon size={16} weight="bold" aria-hidden="true" />}</>}>
    <div className="c-menu-group"><div className="c-menu-card">{choices.map(choice =>
      <NavigationLink key={choice.href} className="nevora-action-menu-item" href={choice.href} intent="full" scroll={false}
        aria-current={choice.selected ? "page" : undefined} onNavigate={event => {
          if (!router) return;
          event.preventDefault();
          document.getElementById(id)?.hidePopover();
          transition(() => {
            select(choice.name);
            router.push(choice.href, { scroll: false });
          });
        }}>{choice.name}</NavigationLink>
    )}</div></div>
  </ActionMenu>;
}
