import { describe, expect, it, vi } from "vitest"
import { TestContainer } from "dioc/testing"

import { getDefaultRESTRequest } from "~/helpers/rest/default"
import { HoppTabSaveContext } from "~/helpers/tab/document"
import { nextTick } from "vue"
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

  describe("tabs per workspace", () => {
    const teamA = {
      type: "team" as const,
      teamID: "A",
      teamName: "Team A",
      role: null,
    }
    const teamB = { ...teamA, teamID: "B", teamName: "Team B" }
    const personal = { type: "personal" as const }

    const openNamed = (service: WorkspaceTabsService, name: string) =>
      service.createNewTab({
        type: "request",
        request: { ...getDefaultRESTRequest(), name },
        isDirty: false,
      })

    const shownNames = (service: WorkspaceTabsService) =>
      service
        .getActiveTabs()
        .value.map((tab) =>
          tab.document.type === "request" ? tab.document.request.name : "?"
        )

    it("shows a fresh empty tab in a workspace opened for the first time", async () => {
      const service = makeService()
      openNamed(service, "personal-1")

      service.attachToWorkspace(teamA)
      await nextTick()

      const tabs = service.getActiveTabs().value
      expect(tabs).toHaveLength(1)
      expect(service.isOnlyPristineTab(tabs[0].id)).toBe(true)
    })

    it("restores each workspace's tabs and active tab on return", async () => {
      const service = makeService()
      const p1 = openNamed(service, "personal-1")
      openNamed(service, "personal-2")
      service.setActiveTab(p1.id)

      service.attachToWorkspace(teamA)
      openNamed(service, "a-1")

      service.attachToWorkspace(teamB)
      openNamed(service, "b-1")

      service.attachToWorkspace(personal)
      await nextTick()
      expect(shownNames(service)).toEqual([
        "Untitled",
        "personal-1",
        "personal-2",
      ])
      expect(service.currentTabID.value).toEqual(p1.id)

      service.attachToWorkspace(teamA)
      await nextTick()
      expect(shownNames(service)).toEqual(["Untitled", "a-1"])
    })

    it("keeps refs to a parked tab working", async () => {
      const service = makeService()
      const tab = openNamed(service, "running")
      const ref = service.getTabRef(tab.id)

      service.attachToWorkspace(teamA)
      await nextTick()

      // e.g. a response arriving for a request sent before the switch
      ref.value.document.isDirty = true
      expect(ref.value.document.isDirty).toBe(true)

      service.attachToWorkspace(personal)
      expect(service.getTabRef(tab.id).value.document.isDirty).toBe(true)
    })

    it("finds parked tabs by save context", () => {
      const service = makeService()
      const tab = openRequestTab(service, {
        originLocation: "user-collection",
        folderPath: "0",
        requestIndex: 3,
      })

      service.attachToWorkspace(teamA)

      expect(
        service.getTabRefWithSaveContext({
          originLocation: "user-collection",
          folderPath: "0",
          requestIndex: 3,
        })?.value.id
      ).toEqual(tab.id)
    })

    it("counts only the shown workspace's unsaved tabs", () => {
      const service = makeService()
      const tab = openNamed(service, "dirty")
      tab.document.isDirty = true
      expect(service.getDirtyTabsCount()).toBe(1)

      service.attachToWorkspace(teamA)
      expect(service.getDirtyTabsCount()).toBe(0)
    })

    it("drops unsaved tabs when asked to discard them", async () => {
      const service = makeService()
      openNamed(service, "saved")
      const dirty = openNamed(service, "dirty")
      service.getTabRef(dirty.id).value.document.isDirty = true

      service.attachToWorkspace(teamA, { discardUnsaved: true })
      service.attachToWorkspace(personal)
      await nextTick()

      expect(shownNames(service)).toEqual(["Untitled", "saved"])
    })

    it("discards parked team workspaces", async () => {
      const service = makeService()
      service.attachToWorkspace(teamA)
      openNamed(service, "a-1")
      service.attachToWorkspace(personal)

      expect(service.getParkedWorkspaceKeys()).toEqual(["team:A"])
      service.discardParkedWorkspaces((key) => key.startsWith("team:"))
      expect(service.getParkedWorkspaceKeys()).toEqual([])

      service.attachToWorkspace(teamA)
      await nextTick()
      expect(shownNames(service)).toEqual(["Untitled"])
    })

    it("persists every workspace and restores them", async () => {
      const service = makeService()
      openNamed(service, "personal-1")
      service.attachToWorkspace(teamA)
      openNamed(service, "a-1")

      const saved = JSON.parse(
        JSON.stringify(service.persistableTabState.value)
      )
      expect(saved.workspaceKey).toEqual("team:A")
      expect(Object.keys(saved.stashedWorkspaces)).toEqual(["personal"])

      // A reload starts in the personal workspace
      const restored = makeService()
      restored.loadTabsFromPersistedState(saved)
      await nextTick()
      expect(shownNames(restored)).toEqual(["Untitled", "personal-1"])

      restored.attachToWorkspace(teamA)
      await nextTick()
      expect(shownNames(restored)).toEqual(["Untitled", "a-1"])
    })

    it("treats state saved before workspace scoping as personal", () => {
      const service = makeService()
      service.loadTabsFromPersistedState({
        lastActiveTabID: "old",
        orderedDocs: [
          {
            tabID: "old",
            doc: {
              type: "request",
              request: { ...getDefaultRESTRequest(), name: "old" },
              isDirty: false,
            },
          },
        ],
      })

      expect(shownNames(service)).toEqual(["old"])
      expect(service.getParkedWorkspaceKeys()).toEqual([])
    })
  })
})
