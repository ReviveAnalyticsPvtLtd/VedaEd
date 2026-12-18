

const RULE_SOURCES = ["Common", "Board", "State", "Facility"];

const RULE_CATEGORIES = [
  "Affiliation",
  "Safety",
  "Health",
  "Transport",
  "Staff",
];

const RULE_STATUSES = ["Draft", "Active", "Inactive"];

const RENEWAL_FREQUENCIES = [
  "Annual",
  "2 Years",
  "3 Years",
  "5 Years",
  "Not Fixed",
];

const APPLICABILITY_SCOPES = [
  "All Schools",
  "Board",
  "State",
  "Facility",
];

const BOARDS = ["All", "CBSE", "ICSE", "State Board"];

const SCHOOL_TYPES = ["All", "Private", "Government", "International"];

const FACILITIES = ["None", "Transport", "Hostel", "Science Lab", "Canteen"];

const TEMPLATE_STATUSES = ["Active", "Inactive"];

const INDIAN_STATES = [
  "All",
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chhattisgarh",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
  "Andaman and Nicobar Islands",
  "Chandigarh",
  "Dadra and Nagar Haveli and Daman and Diu",
  "Delhi",
  "Jammu and Kashmir",
  "Ladakh",
  "Lakshadweep",
  "Puducherry",
];

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 200;

module.exports = {
  RULE_SOURCES,
  RULE_CATEGORIES,
  RULE_STATUSES,
  RENEWAL_FREQUENCIES,
  APPLICABILITY_SCOPES,
  BOARDS,
  SCHOOL_TYPES,
  FACILITIES,
  TEMPLATE_STATUSES,
  INDIAN_STATES,
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
};
