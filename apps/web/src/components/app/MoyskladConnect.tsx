"use client"

import WarehouseConnect from "@/components/app/WarehouseConnect"
import { api } from "@/lib/api"

/** МойСклад: владелец вставляет токен доступа к JSON API. */
export default function MoyskladConnect() {
  return (
    <WarehouseConnect
      ns="connect.moysklad"
      inputName="moysklad-api-token"
      load={() => api.moysklad.get()}
      connect={(key) => api.moysklad.post({ token: key })}
      remove={() => api.moysklad.delete()}
    />
  )
}
