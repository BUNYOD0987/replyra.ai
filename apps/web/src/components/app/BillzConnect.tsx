"use client"

import WarehouseConnect from "@/components/app/WarehouseConnect"
import { api } from "@/lib/api"

/** BILLZ: владелец вставляет ключ интеграции (Настройки → Компания → Ключи интеграции). */
export default function BillzConnect() {
  return (
    <WarehouseConnect
      ns="connect.billz"
      inputName="billz-integration-key"
      load={() => api.billz.get()}
      connect={(key) => api.billz.post({ secretKey: key })}
      remove={() => api.billz.delete()}
    />
  )
}
