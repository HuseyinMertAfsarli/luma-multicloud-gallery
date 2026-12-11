import type { Photo } from '../../types/gallery'

export interface DemoState {
  signedIn: boolean
  photos: Photo[]
  likedIds: string[]
}

const dbName = 'luma-local-gallery'
const storeName = 'gallery'
const stateKey = 'state'
const listeners = new Set<() => void>()
let connection: Promise<IDBDatabase> | undefined
let channel: BroadcastChannel | undefined

function notify() {
  listeners.forEach((listener) => listener())
}

function getChannel() {
  if (!channel && typeof BroadcastChannel !== 'undefined') {
    channel = new BroadcastChannel(dbName)
    channel.addEventListener('message', notify)
  }
  return channel
}

export function subscribeToDemo(listener: () => void) {
  listeners.add(listener)
  getChannel()
  return () => { listeners.delete(listener) }
}

async function openDatabase() {
  connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(dbName, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(storeName)
    request.onsuccess = () => {
      const database = request.result
      database.onversionchange = () => {
        database.close()
        connection = undefined
      }
      resolve(database)
    }
    request.onerror = () => reject(request.error)
  }).catch((error: unknown) => {
    connection = undefined
    throw error
  })
  return connection
}

async function transact<Result>(select: (state: DemoState) => Result, write: boolean) {
  const database = await openDatabase()
  return new Promise<Result>((resolve, reject) => {
    const transaction = database.transaction(storeName, write ? 'readwrite' : 'readonly')
    const store = transaction.objectStore(storeName)
    const request = store.get(stateKey)
    let result: Result
    let failure: unknown
    request.onsuccess = () => {
      const state: DemoState = request.result ?? { signedIn: false, photos: [], likedIds: [] }
      try {
        result = select(state)
        if (write) store.put(state, stateKey)
      } catch (error) {
        failure = error
        transaction.abort()
      }
    }
    transaction.oncomplete = () => resolve(result)
    transaction.onabort = () => reject(failure ?? transaction.error ?? new Error('Local storage is unavailable.'))
  })
}

export function readDemo() {
  return transact((state) => state, false)
}

export async function updateDemo<Result>(update: (state: DemoState) => Result) {
  const result = await transact(update, true)
  notify()
  getChannel()?.postMessage(null)
  return result
}
