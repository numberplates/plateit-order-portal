const options = {
  id: [
    {
      label: 'Driving Licence',
      value: 'driving_licence'
    },
    {
      label: 'Passport',
      value: 'passport'
    },
    {
      label: 'National Identity Card',
      value: 'national_id_card'
    },
    {
      label: 'Police Warrant Card',
      value: 'police_warrant_card'
    },
    {
      label: 'Armed Forces Card',
      value: 'armed_forces_card'
    }
  ],
  entitlement: [
    {
      label: 'V5C Registration Certificate (Logbook)',
      value: 'v5c'
    },
    {
      label: 'V5C/2 Green New Keeper Slip',
      value: 'v5c_2'
    },
    {
      label: 'V750 Certificate of Entitlement',
      value: 'v750'
    },
    {
      label: 'V778 Retention Document',
      value: 'v778'
    },
    {
      label: 'V11 Vehicle Tax Reminder or SORN',
      value: 'v11'
    },
    {
      label: 'V379 Temporary Registration Certificate',
      value: 'v379'
    },
    {
      label: 'V948 Plate Authorisation Certificate (With Stamp)',
      value: 'v948'
    },
    {
      label: 'Fleet Authorisation',
      value: 'fleet_auth'
    }
  ],
}

/**
 * Provides document subtype options.
 *
 * Adjust these values to mirror the canonical options used by the API.
 *
 * @returns {object}
 */
export function useDocumentOptions() {
  /**
   * Returns subtype options for a requirement type.
   *
   * @param {string|null|undefined} type
   * @returns {Array<object>}
   */
  function getSubtypeOptions(type) {
    return options[type] ?? []
  }

  return {
    getSubtypeOptions
  }
}
