import { getService } from '@services/index'
import type { ServiceInstance } from '@shared/types'

/** What to call an account: its custom name, else the name read from the page (e.g. Gmail address), else the service. */
export function accountLabel(instance: ServiceInstance): string {
  return instance.name ?? instance.autoName ?? getService(instance.serviceId)?.name ?? instance.serviceId
}
