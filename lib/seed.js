const SEED_SERVICES = [
  'Tehilla Hall Morning Service',
  'Tehilla Hall Evening Service',
  'English Service',
  'Tehilla Hall Evening English Service',
  'Vismaya Hall Morning Malayalam Service'
];

const SEED_PEOPLE = [
  'Pastor Arun (Main Leader)', 'Saramma (Main Program Director)',
  'Atul C Arun (Volunteer)', 'N. D. Chacko', 'Rajesh Simon (Simon Rajesh)', 'Mary Chacko',
  'Teddy', 'Freeda', 'Sunita Bijoy', 'Bijoy James', 'Anil K. Matthew', 'Preethi Anil',
  'Elsiy Saji', 'Asha Aravind', 'Elsiy Thomas', 'Neena KP', 'Priya (Mary Jacob)',
  'Dr. Bismy', 'Diya Biju (Daughter of Dr. Bismy)', 'Jacob George', 'Daniel',
  'Reji (K. M. Idikkula)', 'Eliamma Idukula', 'Saji Varghese', 'Thomas Antony',
  'Dr. Emy', 'Dr. Abby', 'Thomas George', 'Suja Thomas', 'C. J. John', 'Molly joy',
  'Dr. Swapna', 'Dr. Jacob Paulose (Jibu Paulose)', 'Rohit A. Kurian', 'Sarah Arun',
  'Roger Raj', 'Iby Roger', 'Colonel George', 'Valsa George'
];

// [group, task name, description]
const SEED_TASKS = [
  ['Music & Audio/Visual (AV)', 'Keyboardist', 'Plays keyboard during praise and worship.'],
  ['Music & Audio/Visual (AV)', 'Sound Mixing & Console', 'Manages the mixer console, ensuring proper levels for microphones, instruments, and keyboards.'],
  ['Music & Audio/Visual (AV)', 'OBS & Live Stream Operator', 'Operates the broadcast computer for OBS and YouTube live streaming.'],
  ['Music & Audio/Visual (AV)', 'VerseView & Presentation Operator', 'Manages screen displays, song lyrics, and PowerPoint presentations using VerseView Bible.'],
  ['Hospitality & Maintenance', 'Snack & Refreshment Management', 'Manages tea, coffee, and refreshment distribution.'],
  ['Hospitality & Maintenance', 'Dishwashing & Clean up', 'Washing dishes and cleaning the refreshment area.'],
  ['Hospitality & Maintenance', 'Floor & Hall Cleaning', 'Sweeping and cleaning the hall floors before and after services.'],
  ['Greeting & Ushering', 'Door Ushers', 'Stands at the main entrance to warmly greet members and visitors.'],
  ['Greeting & Ushering', 'Newcomer Reception', 'Welcomes first-time visitors and helps them with seating and guidance.'],
  ['Greeting & Ushering', 'Post-Service Announcements', 'Delivers key announcements to the congregation after the service.'],
  ['Facility Logistics & Operations', 'Carpet Laying', 'Laying out carpets in the hall before the service.'],
  ['Facility Logistics & Operations', 'Chair Setup', 'Placing and setting up chairs neatly in the hall.'],
  ['Facility Logistics & Operations', 'Chair Stacking', 'Stacking chairs and clearing the hall after the service.'],
  ['Facility Logistics & Operations', 'Appliance & Environmental Control', 'Operating ACs, main lights, ceiling fans, and televisions.'],
  ["Communion (Lord's Table)", 'Table Preparation', 'Prepares the bread and wine for communion.'],
  ["Communion (Lord's Table)", 'Communion Serving', 'Distributes communion elements to the congregation.'],
  ["Communion (Lord's Table)", 'Cup Washing & Cleanup', 'Cleans and stores communion cups and trays after the service.'],
  ['Worship & Word', 'Worship Leading', 'Leads congregational worship, praise, and songs.'],
  ['Worship & Word', 'Scripture Reading & Devotion', 'Reads the Bible passage and delivers a brief devotional message.'],
  ['Worship & Word', 'Sermon / Main Message', 'Delivers the primary sermon for the designated service.']
];

module.exports = { SEED_SERVICES, SEED_PEOPLE, SEED_TASKS };
