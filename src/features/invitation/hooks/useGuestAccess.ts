import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { publicApi } from '../../../lib/api.js';
import { queryKeys } from '../../../lib/queryKeys.js';
import { forgetGuest, loadStoredGuest, readInvitationParams, storeGuest, writeInvitationParams } from '../../../lib/guestSession.js';

/**
 * Who is reading the invitation. A guest is "verified" when their 4-character code
 * (from the link, from this device, or typed in) matches the invited-guest list.
 */
export function useGuestAccess() {
  const client = useQueryClient();
  const [params] = useState(readInvitationParams);
  // A category link has no personal code: the guest is asked for their name, unless this device already knows them.
  const [code, setCode] = useState(() => params.code || (params.category ? '' : loadStoredGuest()?.slug || ''));
  const category = useQuery({
    queryKey: queryKeys.categoryLink(params.category),
    queryFn: () => publicApi.categoryLink(params.category),
    enabled: Boolean(params.category) && !params.code,
    staleTime: 60_000,
    retry: false,
  });
  // A guest who already picked their name on this device, from this same category, walks straight in.
  useEffect(() => {
    const known = loadStoredGuest();
    if (!params.category || code || !category.data || !known) return;
    if (known.category.trim().toLowerCase() === category.data.name.trim().toLowerCase()) setCode(known.slug);
  }, [params.category, code, category.data]);

  // Re-verified on every visit, even for a stored guest, so check-in status is fresh.
  const verification = useQuery({
    queryKey: queryKeys.guestAccess(code),
    queryFn: () => publicApi.verifyCode(code),
    enabled: code.length === 4,
  });
  // A code the server really answered "not on the list" for is dropped everywhere: the saved login, address details, cached answers
  // and the link's code and name. The page then reads as if no code had ever been given. An error or no signal proves nothing,
  // so those leave everything as it is (a guest verified earlier on this device stays unlocked offline).
  const [refused, setRefused] = useState(false);
  const answer = verification.data;
  useEffect(() => {
    if (!answer || !answer.answered || answer.isValid || answer.deviceLocked || code.length !== 4) return;
    setRefused(true);
    void forgetGuest(code);
    client.removeQueries({ queryKey: queryKeys.guestDetails(code) });
    setCode('');
  }, [answer, code, client]);

  // With no connection the code cannot be checked; a guest verified earlier on this device stays unlocked.
  const stored = loadStoredGuest();
  const checked = verification.data?.isValid ? verification.data.guest : null;
  const guest = checked ?? (verification.data?.offline && stored?.slug === code ? stored : null);

  useEffect(() => {
    if (guest) storeGuest(guest);
  }, [guest]);

  // The invitation is tied to another device: the code is right, so nothing is forgotten, but nothing opens either.
  const deviceLocked = answer?.deviceLocked === true;

  const pick = useMutation({
    mutationFn: (guestId: string) => publicApi.pickFromCategory(params.category, guestId),
    onSuccess: (res) => {
      if (!res.isValid || !res.guest) return;
      client.setQueryData(queryKeys.guestAccess(res.guest.slug), res);
      setCode(res.guest.slug);
      writeInvitationParams(res.guest);
    },
  });
  /** Show the "who are you?" screen: a category link was opened and nobody has been picked yet. */
  const categoryChoice = params.category && !params.code && !code && category.data ? category.data : null;

  const unlock = useMutation({
    mutationFn: publicApi.verifyCode,
    onSuccess: (res) => {
      if (!res.isValid || !res.guest) return;
      client.setQueryData(queryKeys.guestAccess(res.guest.slug), res);
      setCode(res.guest.slug);
      writeInvitationParams(res.guest);
    },
  });

  return {
    guest,
    isChecking: verification.isLoading || (Boolean(params.category) && !params.code && category.isLoading),
    categoryChoice,
    pickName: pick.mutateAsync,
    deviceLocked,
    deviceLockedMessage: answer?.message ?? '',
    /** Name on the cover: the verified guest, else the link's ?to=, else a polite default. */
    displayName: guest?.name || (refused ? '' : params.name) || 'Tamu Undangan',
    unlock: unlock.mutateAsync,
  };
}
