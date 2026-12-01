
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// Replace these two values with your own Supabase details.
const SUPABASE_URL = 'https://lrcnworfhrrntdltzgpe.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_yBLxiC7z_ZymMMveeQN9Ug_Bok2ubsZ';

const supabase = createClient(
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY
);

const form = document.getElementById('applicationForm');
const message = document.getElementById('formMessage');
const submitButton = document.getElementById('submitButton');

form.addEventListener('submit', async (event) => {
  event.preventDefault();

  submitButton.disabled = true;
  submitButton.textContent = 'Submitting...';
  message.textContent = 'Please wait while we submit your application.';
  message.style.color = '#155b37';

  const application = {
    student_name: document.getElementById('studentName').value.trim(),
    date_of_birth: document.getElementById('dob').value || null,
    student_email: document.getElementById('studentEmail').value.trim() || null,
    location: document.getElementById('location').value.trim(),
    guardian_name: document.getElementById('guardianName').value.trim(),
    relationship: document.getElementById('relationship').value,
    guardian_phone: document.getElementById('guardianPhone').value.trim(),
    guardian_email: document.getElementById('guardianEmail').value.trim() || null,
    course_interest: Array.from(
  document.querySelectorAll('input[name="courseInterest"]:checked')
).map(input => input.value).join(', '),
    delivery_mode: document.getElementById('deliveryMode').value,
    preferred_schedule: document.getElementById('preferredSchedule').value.trim() || null,
    additional_notes: document.getElementById('notes').value.trim() || null,
    privacy_consent: document.getElementById('privacyConsent').checked,
    status: 'pending'
  };
if (!application.course_interest) {
  message.textContent = 'Please select at least one programme.';
  message.style.color = 'red';
  submitButton.disabled = false;
  submitButton.textContent = 'Submit Registration';
  return;
}

const ageOnToday = (dob) => {
  if (!dob) return null;
  const birth = new Date(`${dob}T00:00:00`);
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  if (today.getMonth() < birth.getMonth() ||
      (today.getMonth() === birth.getMonth() && today.getDate() < birth.getDate())) age--;
  return age;
};
const applicantAge = ageOnToday(application.date_of_birth);

// If date of birth is omitted, "Self" identifies an adult applicant.
// Otherwise, an unknown age is treated as a minor for safeguarding and
// the guardian receives the portal invitation.
const isAdultApplicant = applicantAge !== null
  ? applicantAge >= 18
  : application.relationship === 'Self';

if (isAdultApplicant && !application.student_email) {
  message.textContent = 'Please provide the student’s email address for their portal invitation.';
  message.style.color = 'red';
  submitButton.disabled = false;
  submitButton.textContent = 'Submit Registration';
  document.getElementById('studentEmail').focus();
  return;
}
if (!isAdultApplicant && !application.guardian_email) {
  message.textContent = 'Please provide the parent or guardian’s email address for the portal invitation.';
  message.style.color = 'red';
  submitButton.disabled = false;
  submitButton.textContent = 'Submit Registration';
  document.getElementById('guardianEmail').focus();
  return;
}
  try {
    // Submit through a server-side function. The public website must not
    // request SELECT access to the applications table just to obtain the ID.
    const { data: submittedApplication, error: submitError } =
      await supabase.functions.invoke('submit-student-application', {
        body: application
      });

    if (submitError) throw submitError;
    if (!submittedApplication?.success || !submittedApplication?.application_id) {
      throw new Error(submittedApplication?.error || 'Application could not be saved.');
    }

    // The application is already saved. A notification failure must not make
    // the applicant think the registration itself failed.
    try {
      const { data: notification, error: notificationError } =
        await supabase.functions.invoke('notify-new-application', {
          body: { application_id: submittedApplication.application_id }
        });

      if (notificationError || notification?.error) {
        console.error('Admin email notification failed:', notificationError || notification);
      }
    } catch (notificationError) {
      console.error('Admin email notification failed:', notificationError);
    }

    message.textContent =
      'Thank you! Your registration has been submitted successfully. Our team will contact you.';
    message.style.color = 'green';

    form.reset();

  } catch (error) {
    console.error('Registration error:', error);

    message.textContent =
      'We could not submit your application. Please try again or contact our office.';
    message.style.color = 'red';

  } finally {
    submitButton.disabled = false;
    submitButton.textContent = 'Submit Registration';
  }
});
