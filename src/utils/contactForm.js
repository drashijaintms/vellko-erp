import { getClientIp } from './clientIp';

export const FEEDXO_INGEST_URL = 'https://app.feedxo.io/api/v1/source/b97e30e6-2c7c-42f7-bb52-d78eefc2be23/ingest?api_key=f53c2707f0bf4962b0a21e89ceee057d';

export const INITIAL_CONTACT_FORM_DATA = {
  fullName: '',
  workEmail: '',
  phoneNumber: '',
  companyName: '',
  jobTitle: '',
  companySize: '1-10 employees',
  requirements: ''
};

export function hasFilledContactFields(formData) {
  return [
    formData.fullName,
    formData.phoneNumber,
    formData.workEmail,
    formData.companyName,
    formData.jobTitle,
    formData.requirements
  ].some((val) => String(val || '').trim().length > 0);
}

export async function buildContactPayload(formData, ipAddress, defaults, options = {}) {
  const { isCallNow = false } = options;
  const pageurl = typeof window !== 'undefined' ? window.location.href : defaults.pageUrl;
  const sourcePage = typeof window !== 'undefined' ? window.location.pathname : defaults.sourcePage;
  const resolvedIp = ipAddress || (await getClientIp());

  if (isCallNow) {
    return {
      type: 'contactform',
      action: 'call_now',
      pageurl,
      sourcePage,
      ipaddress: resolvedIp,
      fullName: formData.fullName || 'Direct Caller',
      name: formData.fullName || 'Direct Caller',
      workEmail: formData.workEmail || 'N/A',
      email: formData.workEmail || 'N/A',
      phoneNumber: formData.phoneNumber || 'N/A',
      phone: formData.phoneNumber || 'N/A',
      companyName: formData.companyName || 'N/A',
      company: formData.companyName || 'N/A',
      jobTitle: formData.jobTitle || 'N/A',
      companySize: formData.companySize || '1-10 employees',
      requirements: formData.requirements ? `[Call Now] ${formData.requirements}` : '[Call Now Clicked]',
      message: formData.requirements ? `[Call Now] ${formData.requirements}` : '[Call Now Clicked]'
    };
  }

  return {
    type: 'contactform',
    pageurl,
    sourcePage,
    ipaddress: resolvedIp,
    fullName: formData.fullName,
    name: formData.fullName,
    workEmail: formData.workEmail,
    email: formData.workEmail,
    phoneNumber: formData.phoneNumber,
    phone: formData.phoneNumber,
    companyName: formData.companyName,
    company: formData.companyName,
    jobTitle: formData.jobTitle,
    companySize: formData.companySize,
    requirements: formData.requirements,
    message: formData.requirements
  };
}
