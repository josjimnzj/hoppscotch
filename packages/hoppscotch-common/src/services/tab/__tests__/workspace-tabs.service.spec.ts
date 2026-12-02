import { describe, expect, it, vi } from "vitest"
import { TestContainer } from "dioc/testing"

import { getDefaultRESTRequest } from "~/helpers/rest/default"
import { HoppTabSaveContext } from "~/helpers/tab/document"
import { WorkspaceTabsService } from "../workspace-tabs"

// The persistence import drags in stores with top-level side effects that
// can't run in this bare container; matching never touches it (hoisted mock)
vi.mock("../../persistence", () => ({
  PersistenceService: class {},
  STORE_KEYS: {},
}))

const makeService = () => {
  const container = new TestContainer()
  return container.bind(WorkspaceTabsService)
}

const openRequestTab = (
  service: WorkspaceTabsService,
  saveContext: HoppTabSaveContext,
  requestFields?: { _ref_id?: string; id?: string }
) =>
  service.createNewTab({
    type: "request",
    request: { ...getDefaultRESTRequest(), ...requestFields },
    isDirty: false,
    saveContext,
  })

describe("WorkspaceTabsService", () => {
  describe("getTabRefWithSaveContext", () => {
    it("matches positionally when neither side has a requestRefID", () => {
      const service = makeService()

      const tab = openRequestTab(service, {
        originLocation: "user-collection",
        folderPath: "0",
        requestIndex: 1,
      })

      const found = service.getTabRefWithSaveContext({
        originLocation: "user-collection",
        folderPath: "0",
        requestIndex: 1,
      })

      expect(found?.value.id).toEqual(tab.id)
    })

    it("does not match a different position when neither side has a requestRefID", () => {
      const service = makeService()

      openRequestTab(service, {
        originLocation: "user-collection",
        folderPath: "0",
        requestIndex: 1,
      })

      expect(
        service.getTabRefWithSaveContext({
          originLocation: "user-collection",
          folderPath: "0",
          requestIndex: 0,
        })
      ).toBeNull()
    })

    it("matches on requestRefID even when the tab's index has drifted", () => {
      const service = makeService()

      const tab = openRequestTab(service, {
        originLocation: "user-collection",
        folderPath: "0",
        requestIndex: 1,
        requestRefID: "req_a",
      })

      const found = service.getTabRefWithSaveContext({
        originLocation: "user-collection",
        folderPath: "0",
        requestIndex: 0,
        requestRefID: "req_a",
      })

      expect(found?.value.id).toEqual(tab.id)
    })

    it("does not match a tab holding a different request at the same position", () => {
      const service = makeService()

      openRequestTab(service, {
        originLocation: "user-collection",
        folderPath: "0",
        requestIndex: 0,
        requestRefID: "req_other",
      })

      expect(
        service.getTabRefWithSaveContext({
          originLocation: "user-collection",
          folderPath: "0",
          requestIndex: 0,
          requestRefID: "req_a",
        })
      ).toBeNull()
    })

    it("does not match an identity-less tab when the lookup names its request", () => {
      const service = makeService()

      openRequestTab(service, {
        originLocation: "user-collection",
        folderPath: "0",
        requestIndex: 1,
      })

      expect(
        service.getTabRefWithSaveContext({
          originLocation: "user-collection",
          folderPath: "0",
          requestIndex: 1,
          requestRefID: "req_a",
        })
      ).toBeNull()
    })

    it("identifies a tab without a context ref by the request it holds", () => {
      const service = makeService()

      // Context predates ref ids, but the held request names itself — found
      // even though its index has drifted
      const tab = openRequestTab(
        service,
        {
          originLocation: "user-collection",
          folderPath: "0",
          requestIndex: 5,
        },
        { _ref_id: "req_a" }
      )

      const found = service.getTabRefWithSaveContext({
        originLocation: "user-collection",
        folderPath: "0",
        requestIndex: 1,
        requestRefID: "req_a",
      })

      expect(found?.value.id).toEqual(tab.id)
    })

    it("identifies a legacy tab by the backend id its request holds", () => {
      const service = makeService()

      const tab = openRequestTab(
        service,
        {
          originLocation: "user-collection",
          folderPath: "0",
          requestIndex: 3,
        },
        { id: "backend_1" }
      )

      const found = service.getTabRefWithSaveContext({
        originLocation: "user-collection",
        folderPath: "0",
        requestIndex: 1,
        requestRefID: "backend_1",
      })

      expect(found?.value.id).toEqual(tab.id)
    })

    it("rejects a stale tab holding a different request at reused coordinates", () => {
      const service = makeService()

      openRequestTab(
        service,
        {
          originLocation: "user-collection",
          folderPath: "0",
          requestIndex: 1,
        },
        { _ref_id: "req_other" }
      )

      expect(
        service.getTabRefWithSaveContext({
          originLocation: "user-collection",
          folderPath: "0",
          requestIndex: 1,
          requestRefID: "req_a",
        })
      ).toBeNull()
    })

    it("falls back to position when the lookup has no requestRefID but the tab does", () => {
      const service = makeService()

      const tab = openRequestTab(service, {
        originLocation: "user-collection",
        folderPath: "0",
        requestIndex: 1,
        requestRefID: "req_a",
      })

      const found = service.getTabRefWithSaveContext({
        originLocation: "user-collection",
        folderPath: "0",
        requestIndex: 1,
      })

      expect(found?.value.id).toEqual(tab.id)
    })

    it("treats an empty-string requestRefID as missing on both sides", () => {
      const service = makeService()

      // Some creation paths store "" when a request has neither `_ref_id` nor `id`
      const tab = openRequestTab(service, {
        originLocation: "user-collection",
        folderPath: "0",
        requestIndex: 1,
        requestRefID: "",
      })

      const found = service.getTabRefWithSaveContext({
        originLocation: "user-collection",
        folderPath: "0",
        requestIndex: 1,
        requestRefID: "",
      })

      expect(found?.value.id).toEqual(tab.id)
    })

    it("scopes example lookups by exampleID", () => {
      const service = makeService()

      const requestTab = openRequestTab(service, {
        originLocation: "user-collection",
        folderPath: "0",
        requestIndex: 1,
      })

      const exampleTab = openRequestTab(service, {
        originLocation: "user-collection",
        folderPath: "0",
        requestIndex: 1,
        exampleID: "0",
      })

      const foundRequest = service.getTabRefWithSaveContext({
        originLocation: "user-collection",
        folderPath: "0",
        requestIndex: 1,
      })

      const foundExample = service.getTabRefWithSaveContext({
        originLocation: "user-collection",
        folderPath: "0",
        requestIndex: 1,
        exampleID: "0",
      })

      expect(foundRequest?.value.id).toEqual(requestTab.id)
      expect(foundExample?.value.id).toEqual(exampleTab.id)
    })

    it("matches team tabs by requestID and exampleID", () => {
      const service = makeService()

      const tab = openRequestTab(service, {
        originLocation: "team-collection",
        requestID: "team_req_1",
      })

      const found = service.getTabRefWithSaveContext({
        originLocation: "team-collection",
        requestID: "team_req_1",
      })

      expect(found?.value.id).toEqual(tab.id)

      expect(
        service.getTabRefWithSaveContext({
          originLocation: "team-collection",
          requestID: "team_req_1",
          exampleID: "0",
        })
      ).toBeNull()
    })
  })

  describe("getTabsRefWithSaveContext", () => {
    it("returns every tab matching the save context", () => {
      const service = makeService()

      const first = openRequestTab(service, {
        originLocation: "user-collection",
        folderPath: "0",
        requestIndex: 1,
        requestRefID: "req_a",
      })

      // A duplicate of the same request whose index has drifted
      const second = openRequestTab(service, {
        originLocation: "user-collection",
        folderPath: "0",
        requestIndex: 0,
        requestRefID: "req_a",
      })

      const found = service.getTabsRefWithSaveContext({
        originLocation: "user-collection",
        folderPath: "0",
        requestIndex: 1,
        requestRefID: "req_a",
      })

      expect(found.map((tab) => tab.value.id)).toEqual([first.id, second.id])
    })

    it("returns an empty array when nothing matches", () => {
      const service = makeService()

      expect(
        service.getTabsRefWithSaveContext({
          originLocation: "user-collection",
          folderPath: "0",
          requestIndex: 0,
        })
      ).toEqual([])
    })
  })

  describe("closing the last tab", () => {
    it("replaces it with an empty Untitled request tab", () => {
      const service = makeService()
      const tabs = service.getActiveTabs()
      const [only] = tabs.value

      only.document = {
        type: "request",
        request: { ...getDefaultRESTRequest(), endpoint: "https://x.test" },
        isDirty: true,
      }

      expect(service.closeTab(only.id)).toBe(true)
      expect(tabs.value).toHaveLength(1)

      const replacement = tabs.value[0]
      expect(replacement.id).not.toEqual(only.id)
      expect(service.currentTabID.value).toEqual(replacement.id)
      expect(replacement.document.type).toEqual("request")
      expect(replacement.document.isDirty).toBe(false)
      expect(service.isOnlyPristineTab(replacement.id)).toBe(true)
    })

    it("can reopen the closed last tab", () => {
      const service = makeService()
      const [only] = service.getActiveTabs().value

      service.closeTab(only.id)

      expect(service.reopenClosedTab()).toBe(true)
      expect(service.getActiveTabs().value.map((t) => t.id)).toContain(only.id)
      expect(service.currentTabID.value).toEqual(only.id)
    })
  })

  describe("isOnlyPristineTab", () => {
    it("is false once there is more than one tab", () => {
      const service = makeService()
      const [first] = service.getActiveTabs().value
      service.createNewTab({
        type: "request",
        request: getDefaultRESTRequest(),
        isDirty: false,
      })

      expect(service.isOnlyPristineTab(first.id)).toBe(false)
    })

    it("is false for an edited, dirty or saved request", () => {
      const service = makeService()
      const [only] = service.getActiveTabs().value
      expect(service.isOnlyPristineTab(only.id)).toBe(true)

      only.document = {
        type: "request",
        request: { ...getDefaultRESTRequest(), method: "POST" },
        isDirty: false,
      }
      expect(service.isOnlyPristineTab(only.id)).toBe(false)

      only.document = {
        type: "request",
        request: getDefaultRESTRequest(),
        isDirty: false,
        saveContext: {
          originLocation: "user-collection",
          folderPath: "0",
          requestIndex: 0,
        },
      }
      expect(service.isOnlyPristineTab(only.id)).toBe(false)
    })
  })
})
