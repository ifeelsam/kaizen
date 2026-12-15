import { useSyncExternalStore } from 'react';
import { getSyncStatus, subscribeSyncStatus } from './status';

export const useSyncStatus = () => useSyncExternalStore(subscribeSyncStatus, getSyncStatus);
