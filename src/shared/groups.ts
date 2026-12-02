import type { ServiceInstance } from './types'

/** All accounts of one service, shown as a single sidebar icon. */
export interface ServiceGroup {
  serviceId: string
  instances: ServiceInstance[]
}

/** Group accounts by service, keeping services in order of first appearance. */
export function groupByService(list: ServiceInstance[]): ServiceGroup[] {
  const groups: ServiceGroup[] = []
  const byService = new Map<string, ServiceGroup>()
  for (const inst of list) {
    let g = byService.get(inst.serviceId)
    if (!g) {
      g = { serviceId: inst.serviceId, instances: [] }
      byService.set(inst.serviceId, g)
      groups.push(g)
    }
    g.instances.push(inst)
  }
  return groups
}

/** Same accounts, with each service's accounts made contiguous (services keep their first position). */
export function keepServicesTogether(list: ServiceInstance[]): ServiceInstance[] {
  return groupByService(list).flatMap((g) => g.instances)
}

/** The account to show when a service's icon is clicked: the last one used, else its first enabled one. */
export function groupTarget(group: ServiceGroup, lastActive: Record<string, string>): ServiceInstance | undefined {
  const enabled = group.instances.filter((i) => i.enabled)
  return enabled.find((i) => i.id === lastActive[group.serviceId]) ?? enabled[0]
}
