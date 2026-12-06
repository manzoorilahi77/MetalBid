import { useEffect, useState } from 'react';
import { getPublicContact } from '../../api/publicApi';

/* The platform's published contact details, fetched once. They are filled in
   by an administrator; every field is null until then, and the pages that show
   them say so rather than printing a placeholder. `null` while loading. */
export function usePublicContact() {
  const [contact, setContact] = useState(null);

  useEffect(() => {
    let live = true;
    getPublicContact().then((c) => { if (live) setContact(c); });
    return () => { live = false; };
  }, []);

  return contact;
}
