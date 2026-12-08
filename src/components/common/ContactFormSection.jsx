import { useState } from 'react';
import { Phone, Mail, MapPin, Globe } from 'lucide-react';
import { useClientIp, getClientIp, sanitizePhoneNumber } from '../../utils/clientIp';

const FacebookIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
    <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
  </svg>
);

const InstagramIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
    <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
    <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
  </svg>
);

const FEEDXO_INGEST_URL = 'https://app.feedxo.io/api/v1/source/b97e30e6-2c7c-42f7-bb52-d78eefc2be23/ingest?api_key=f53c2707f0bf4962b0a21e89ceee057d';

export default function ContactFormSection({ title, subtitle, showHeading = true, customClass }) {
  const [formData, setFormData] = useState({
    fullName: '',
    workEmail: '',
    phoneNumber: '',
    companyName: '',
    jobTitle: '',
    companySize: '1-10 employees',
    requirements: ''
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const ipAddress = useClientIp();

  const handleChange = (e) => {
    const { name, value } = e.target;
    const nextValue = name === 'phoneNumber' ? sanitizePhoneNumber(value) : value;
    setFormData((prev) => ({ ...prev, [name]: nextValue }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!/^\d{10}$/.test(formData.phoneNumber)) {
      alert('Please enter a valid 10-digit phone number.');
      return;
    }
    setIsSubmitting(true);

    const pageurl = typeof window !== 'undefined' ? window.location.href : 'https://vellkoerp.com/';
    const sourcePage = typeof window !== 'undefined' ? window.location.pathname : '/';
    const resolvedIp = ipAddress || (await getClientIp());

    const payload = {
      type: 'contactform',
      pageurl: pageurl,
      sourcePage: sourcePage,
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

    try {
      // 1. Send to Feedxo API
      try {
        await fetch(FEEDXO_INGEST_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
      } catch (feedxoErr) {
        console.warn('Feedxo Ingest Notice:', feedxoErr);
      }

      // 2. Also save to local backend database
      const response = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      alert(`Thank you, ${formData.fullName}! Your message has been sent successfully.`);
      setFormData({
        fullName: '',
        workEmail: '',
        phoneNumber: '',
        companyName: '',
        jobTitle: '',
        companySize: '1-10 employees',
        requirements: ''
      });
    } catch (error) {
      console.error('Error submitting contact form:', error);
      alert('Error sending message. Please check your connection.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCallNow = async () => {
    // 1. Open the tel dialer with requested number
    window.location.href = 'tel:+91-7880107201';

    const hasData = formData.fullName || formData.phoneNumber || formData.workEmail || formData.companyName || formData.jobTitle || formData.requirements;
    const pageurl = typeof window !== 'undefined' ? window.location.href : 'https://vellkoerp.com/';
    const sourcePage = typeof window !== 'undefined' ? window.location.pathname : '/';
    const resolvedIp = ipAddress || (await getClientIp());

    const callPayload = {
      type: 'contactform',
      action: 'call_now',
      pageurl: pageurl,
      sourcePage: sourcePage,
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

    // Submit details to Feedxo & local backend if entered
    try {
      fetch(FEEDXO_INGEST_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        keepalive: true,
        body: JSON.stringify(callPayload)
      }).catch(() => {});

      fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        keepalive: true,
        body: JSON.stringify(callPayload)
      }).catch(() => {});

      if (hasData) {
        setFormData({
          fullName: '',
          workEmail: '',
          phoneNumber: '',
          companyName: '',
          jobTitle: '',
          companySize: '1-10 employees',
          requirements: ''
        });
      }
    } catch (error) {
      console.error('Error submitting call inquiry:', error);
    }
  };

  return (
    <section className={customClass || "contact-form-section-wrapper"} id="contact-form">
      <div className="contact-page-container">
        {showHeading && (
          <div className="contact-section-header">
            <h2 className="contact-section-main-heading">
              {title || <>Get in Touch with Our <span className="red-highlight">ERP Experts</span></>}
            </h2>
            <p className="contact-section-sub-desc">
              {subtitle || "Have questions or ready to transform your business? Fill out the form below and our team will get back to you promptly."}
            </p>
          </div>
        )}

        <div className="contact-main-card animate-fade-in">
          {/* Left Column - Form */}
          <div className="contact-left-col">
            <form onSubmit={handleSubmit}>
              <input type="hidden" name="type" value="contactform" />
              <input type="hidden" name="pageurl" value={typeof window !== 'undefined' ? window.location.href : 'https://vellkoerp.com/'} />
              <input type="hidden" name="ipaddress" value={ipAddress} />
              <div className="contact-form-grid">
                <div className="contact-form-group">
                  <label htmlFor="fullName" className="contact-label">Full Name</label>
                  <input type="text" id="fullName" name="fullName" placeholder="Enter your full name"
                    value={formData.fullName} onChange={handleChange} className="contact-input" required />
                </div>

                <div className="contact-form-group">
                  <label htmlFor="workEmail" className="contact-label">Work Email</label>
                  <input type="email" id="workEmail" name="workEmail" placeholder="Enter your email"
                    value={formData.workEmail} onChange={handleChange} className="contact-input" required />
                </div>

                <div className="contact-form-group">
                  <label htmlFor="phoneNumber" className="contact-label">Phone Number</label>
                  <input type="tel" id="phoneNumber" name="phoneNumber" placeholder="Enter 10-digit phone number"
                    inputMode="numeric" minLength={10} maxLength={10} pattern="[0-9]{10}"
                    title="Please enter a 10-digit phone number"
                    value={formData.phoneNumber} onChange={handleChange} className="contact-input" required />
                </div>

                <div className="contact-form-group">
                  <label htmlFor="companyName" className="contact-label">Company Name</label>
                  <input type="text" id="companyName" name="companyName" placeholder="Enter your company name"
                    value={formData.companyName} onChange={handleChange} className="contact-input" required />
                </div>

                <div className="contact-form-group">
                  <label htmlFor="jobTitle" className="contact-label">Job Title / Role-</label>
                  <input type="text" id="jobTitle" name="jobTitle" placeholder="Enter your role"
                    value={formData.jobTitle} onChange={handleChange} className="contact-input" required />
                </div>

                <div className="contact-form-group">
                  <label htmlFor="companySize" className="contact-label">Company Size-</label>
                  <select id="companySize" name="companySize" value={formData.companySize}
                    onChange={handleChange} className="contact-select">
                    <option value="1-10 employees">1-10 employees</option>
                    <option value="11-50 employees">11-50 employees</option>
                    <option value="51-200 employees">51-200 employees</option>
                    <option value="201-500 employees">201-500 employees</option>
                    <option value="500+ employees">500+ employees</option>
                  </select>
                </div>

                <div className="contact-form-group full-width">
                  <label htmlFor="requirements" className="contact-label">
                    Tell us a little about your requirements (Optional)
                  </label>
                  <textarea id="requirements" name="requirements" placeholder="Write Something..."
                    value={formData.requirements} onChange={handleChange} className="contact-textarea">
                  </textarea>
                </div>
              </div>

              <div className="contact-form-actions">
                <button type="submit" className="contact-btn-send" disabled={isSubmitting}>
                  {isSubmitting ? 'Sending...' : 'Send message'}
                </button>
                <button type="button" className="contact-btn-call" onClick={handleCallNow}>
                  Call Now
                </button>
              </div>
            </form>
          </div>

          {/* Right Column - Info */}
          <div className="contact-right-col">
            <h2 className="contact-info-heading">
              We are here to manage everything your{' '}
              <span className="red-highlight">business needs</span>
            </h2>

            <div className="contact-info-list">
              <div className="contact-info-item">
                <div className="contact-info-icon-circle"><Phone size={20} /></div>
                <div className="contact-info-text-group">
                  <span className="contact-info-label">Contact No:</span>
                  <span className="contact-info-value">+91-7880107201</span>
                </div>
              </div>

              <div className="contact-info-item">
                <div className="contact-info-icon-circle"><Mail size={20} /></div>
                <div className="contact-info-text-group">
                  <span className="contact-info-label">Mail ID:</span>
                  <span className="contact-info-value">support@vellkoerp.com</span>
                </div>
              </div>

              <div className="contact-info-item">
                <div className="contact-info-icon-circle"><MapPin size={20} /></div>
                <div className="contact-info-text-group">
                  <span className="contact-info-label">Address:</span>
                  <span className="contact-info-value">Phoenix Corporate Park, Survey No. 359/2 & 359/3, Back Part 2nd Floor, Narmadapuram Road, Bhopal, MP - 462026</span>
                </div>
              </div>

              <div className="contact-info-item">
                <div className="contact-info-icon-circle"><Globe size={20} /></div>
                <div className="contact-info-text-group">
                  <span className="contact-info-label">Website:</span>
                  <span className="contact-info-value">www.vellkoerp.com</span>
                </div>
              </div>
            </div>

            <div className="contact-social-section">
              <span className="contact-social-label">Follow us :</span>
              <div className="contact-social-links">
                <a 
                  href="https://www.facebook.com/VellkoERP" 
                  target="_blank" 
                  rel="noopener noreferrer" 
                  className="contact-social-icon-circle" 
                  aria-label="Facebook"
                >
                  <FacebookIcon />
                </a>
                <a 
                  href="https://www.instagram.com/vellkoerp" 
                  target="_blank" 
                  rel="noopener noreferrer" 
                  className="contact-social-icon-circle" 
                  aria-label="Instagram"
                >
                  <InstagramIcon />
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
