'use server'

import { revalidatePath } from 'next/cache'
import type { ActionResult } from '@/lib/action-result'
import { getAppContext } from '@/lib/context'
import { currentServiceCtx } from '@/lib/service-ctx'
import {
  addTileFor,
  createFromTemplateFor,
  createDashboardFor,
  deleteDashboardFor,
  removeTileFor,
  renameDashboardFor,
  saveLayoutFor,
  setDashboardPeriodFor,
  shareDashboardFor,
} from './dashboards'

const refresh = (id?: string) => {
  revalidatePath('/report')
  if (id) revalidatePath(`/report/dashboard/${id}`)
}

export async function createDashboard(name: string): Promise<ActionResult<{ id: string }>> {
  const r = await createDashboardFor(await currentServiceCtx(), { name })
  refresh()
  return r
}

export async function createFromTemplate(key: string): Promise<ActionResult<{ id: string }>> {
  const c = await getAppContext()
  const r = await createFromTemplateFor({ userId: c.userId, accountId: c.account.id, role: c.role, modules: c.account.modules }, key)
  refresh()
  return r
}

export async function renameDashboard(id: string, name: string): Promise<ActionResult<null>> {
  const r = await renameDashboardFor(await currentServiceCtx(), id, name)
  refresh(id)
  return r
}

export async function setDashboardPeriod(id: string, period: string): Promise<ActionResult<null>> {
  const r = await setDashboardPeriodFor(await currentServiceCtx(), id, period)
  refresh(id)
  return r
}

export async function shareDashboard(id: string, roleIds: string[]): Promise<ActionResult<null>> {
  const r = await shareDashboardFor(await currentServiceCtx(), id, roleIds)
  refresh(id)
  return r
}

export async function deleteDashboard(id: string): Promise<ActionResult<null>> {
  const r = await deleteDashboardFor(await currentServiceCtx(), id)
  refresh()
  return r
}

export async function addTile(dashboardId: string, reportId: string, width?: number, height?: number): Promise<ActionResult<{ id: string }>> {
  const r = await addTileFor(await currentServiceCtx(), dashboardId, reportId, width, height)
  refresh(dashboardId)
  return r
}

export async function saveLayout(dashboardId: string, layout: { id: string; width: number; height: number }[]): Promise<ActionResult<null>> {
  const r = await saveLayoutFor(await currentServiceCtx(), dashboardId, layout)
  refresh(dashboardId)
  return r
}

export async function removeTile(dashboardId: string, tileId: string): Promise<ActionResult<null>> {
  const r = await removeTileFor(await currentServiceCtx(), dashboardId, tileId)
  refresh(dashboardId)
  return r
}
