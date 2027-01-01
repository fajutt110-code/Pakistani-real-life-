import { EnvironmentId } from './types';

export interface JobWaypointStep {
  id: string;
  label: string;
  instruction: string;
  x: number;
  z: number;
  radius: number;
  /** Optional partial payout paid right when reaching this stop (e.g. taxi passenger drop-off fare!) */
  farePkr?: number;
  /** Optional brief action role shown in toast */
  doneToast: string;
}

export interface JobRoutePlan {
  jobId: string;
  env: EnvironmentId;
  /** Optional vehicle auto-assigned when accepting this real-life job */
  assignVehicleType?: 'bike' | 'rickshaw' | 'car' | 'tractor';
  /** Optional exact GLB vehicle ID from vehicleCatalog.ts (e.g. 'taxi', 'ybr_125', 'honda_70') */
  assignVehicleId?: string;
  steps: JobWaypointStep[];
}

/**
 * Multi-step real-life job routes mapped directly onto the exact 3D villageWorld & cityWorld coordinates.
 * Accepting any job puts the player on real tasks (pickups, drop-offs, tool checks, deliveries) — never a 10s idle timer!
 */
export const JOB_ROUTE_PLANS: Record<string, JobRoutePlan> = {
  // === VILLAGE JOBS ===
  farm_helper: {
    jobId: 'farm_helper',
    env: 'village',
    steps: [
      { id: 'fh1', label: 'Khet #1 Water Check', instruction: 'Khet #1 mein ja kar paani check karein', x: -10.4, z: -1.8, radius: 4.0, farePkr: 250, doneToast: 'Khet #1 check complete! (+Rs. 250)' },
      { id: 'fh2', label: 'Khet #2 Crop Check', instruction: 'Khet #2 mein ja kar gandum/fasal dekhein', x: -19.8, z: -1.8, radius: 4.0, farePkr: 250, doneToast: 'Khet #2 check complete! (+Rs. 250)' },
      { id: 'fh3', label: 'Khet #3 Seed Drop', instruction: 'Khet #3 par beejein/check karein', x: -10.4, z: 6.2, radius: 4.0, farePkr: 250, doneToast: 'Khet #3 kaam done! (+Rs. 250)' },
      { id: 'fh4', label: 'Chakki Supervisor', instruction: 'Wapis Chakki Supervisor ko report dein', x: -46, z: -8.2, radius: 4.6, farePkr: 350, doneToast: 'Farm shift complete! (+Rs. 350 bonus)' },
    ],
  },
  tubewell_op: {
    jobId: 'tubewell_op',
    env: 'village',
    steps: [
      { id: 'tw1', label: 'Tube-Well Pump', instruction: 'Tube-Well pump ON karne jayein', x: -48, z: 25.5, radius: 4.5, farePkr: 250, doneToast: 'Tube-Well ON ho gaya! (+Rs. 250)' },
      { id: 'tw2', label: 'West Canal Gate', instruction: 'Khet #4 ki nali kholne jayein', x: -19.8, z: 6.2, radius: 4.2, farePkr: 350, doneToast: 'Paani Khet #4 mein pohanch gaya! (+Rs. 350)' },
      { id: 'tw3', label: 'East Dairy Water', instruction: 'Dairy animals ke paani tank tak jayein', x: 10.4, z: -2.0, radius: 4.4, farePkr: 350, doneToast: 'Dairy tank full! (+Rs. 350)' },
      { id: 'tw4', label: 'Tube-Well Shutdown', instruction: 'Wapis Tube-Well par pump meter check karein', x: -48, z: 25.5, radius: 4.5, farePkr: 350, doneToast: 'Tube-Well shift complete! (+Rs. 350)' },
    ],
  },
  dairy_helper: {
    jobId: 'dairy_helper',
    env: 'village',
    steps: [
      { id: 'dh1', label: 'Dairy Milk Pickup', instruction: 'Dairy se taza doodh ke dabbe uthayein', x: 13.8, z: -1.4, radius: 4.2, farePkr: 250, doneToast: 'Milk cans loaded! (+Rs. 250)' },
      { id: 'dh2', label: 'Choudhry Karyana', instruction: 'Choudhry Karyana Store par doodh dein', x: -5.2, z: -8.5, radius: 4.4, farePkr: 400, doneToast: 'Karyana delivery done! (+Rs. 400)' },
      { id: 'dh3', label: 'Kisan Chai Dhaba', instruction: 'Kisan Chai Dhaba par doodh pohnchayein', x: 29, z: -7.2, radius: 4.6, farePkr: 400, doneToast: 'Chai Dhaba delivery done! (+Rs. 400)' },
      { id: 'dh4', label: 'Village Dairy Shop', instruction: 'Wapis Village Dairy Shop par hisab karein', x: 41, z: -8.2, radius: 4.6, farePkr: 400, doneToast: 'Dairy route complete! (+Rs. 400)' },
    ],
  },
  post_rider: {
    jobId: 'post_rider',
    env: 'village',
    assignVehicleType: 'bike',
    assignVehicleId: 'ybr_125',
    steps: [
      { id: 'pr1', label: 'Dak Pickup', instruction: 'Bike par Masjid chowk se khat & parcel uthayein', x: 5.6, z: -26, radius: 4.5, farePkr: 250, doneToast: 'Dak bag loaded on bike! (+Rs. 250)' },
      { id: 'pr2', label: 'Drop: BHU Clinic', instruction: 'Govt. BHU Clinic ko parcel deliver karein', x: 28, z: -37.2, radius: 4.8, farePkr: 450, doneToast: 'Clinic parcel delivered! (+Rs. 450)' },
      { id: 'pr3', label: 'Drop: Desi Tailor', instruction: 'Desi Tailor ko speed-post khat dein', x: -44, z: 18.8, radius: 4.8, farePkr: 450, doneToast: 'Tailor mail delivered! (+Rs. 450)' },
      { id: 'pr4', label: 'Drop: Pakka House', instruction: 'Pakka Brick House par akhri parcel pohnchayein', x: 0, z: 24.5, radius: 4.8, farePkr: 500, doneToast: 'Postman shift complete! (+Rs. 500)' },
    ],
  },
  construction: {
    jobId: 'construction',
    env: 'village',
    steps: [
      { id: 'co1', label: 'Godown Brick Pickup', instruction: 'Godown se eentein/cement uthayein', x: -68.5, z: -46, radius: 4.8, farePkr: 300, doneToast: 'Bricks picked up! (+Rs. 300)' },
      { id: 'co2', label: 'Pakka Brick House', instruction: 'Pakka Brick House par material utarein', x: 0, z: 24.5, radius: 4.8, farePkr: 500, doneToast: 'Brick delivery complete! (+Rs. 500)' },
      { id: 'co3', label: 'Farmhouse Haveli', instruction: 'Farmhouse Haveli par plastering check karein', x: 24, z: 24.5, radius: 4.8, farePkr: 500, doneToast: 'Haveli brickwork done! (+Rs. 500)' },
      { id: 'co4', label: 'Godown Ustad', instruction: 'Wapis Ustad ko kaam report dein', x: -68.5, z: -46, radius: 4.8, farePkr: 500, doneToast: 'Construction shift complete! (+Rs. 500)' },
    ],
  },

  // === CITY JOBS ===
  workshop_helper: {
    jobId: 'workshop_helper',
    env: 'city',
    steps: [
      { id: 'wh1', label: 'Garage Tool Bench', instruction: 'Garage se wrench & tools uthayein', x: -50, z: -31.5, radius: 4.2, farePkr: 400, doneToast: 'Tools ready! (+Rs. 400)' },
      { id: 'wh2', label: 'Showroom Car Check', instruction: 'Showroom ke bahar wali car ka oil check karein', x: -41, z: -18, radius: 4.6, farePkr: 600, doneToast: 'Car oil & tyre checked! (+Rs. 600)' },
      { id: 'wh3', label: 'Used Car Yard', instruction: 'Used Car Auction Yard mein engine inspect karein', x: -44, z: 40, radius: 4.8, farePkr: 600, doneToast: 'Auction car inspected! (+Rs. 600)' },
      { id: 'wh4', label: 'Ustad Garage', instruction: 'Wapis Ustad Auto Garage report karein', x: -41, z: -34, radius: 4.6, farePkr: 600, doneToast: 'Workshop shift complete! (+Rs. 600)' },
    ],
  },
  shop_clerk: {
    jobId: 'shop_clerk',
    env: 'city',
    steps: [
      { id: 'sc1', label: 'Punjab Super Mart', instruction: 'Punjab Super Mart par shelves set karein', x: 54, z: 53.5, radius: 4.8, farePkr: 600, doneToast: 'Super Mart shelves done! (+Rs. 600)' },
      { id: 'sc2', label: 'Al-Madina Bakery', instruction: 'Al-Madina Bakery se stock bill uthayein', x: -22, z: 53.5, radius: 4.8, farePkr: 650, doneToast: 'Bakery invoice picked! (+Rs. 650)' },
      { id: 'sc3', label: 'Indus Bank', instruction: 'Indus Bank Branch mein cash slip jama karein', x: 13.6, z: -3, radius: 4.6, farePkr: 700, doneToast: 'Bank slip submitted! (+Rs. 700)' },
      { id: 'sc4', label: 'Mall Counter', instruction: 'Wapis Mall Shop Boss ko report dein', x: 22, z: 53.5, radius: 4.8, farePkr: 650, doneToast: 'Mall shift complete! (+Rs. 650)' },
    ],
  },
  delivery_rider: {
    jobId: 'delivery_rider',
    env: 'city',
    assignVehicleType: 'bike',
    assignVehicleId: 'honda_70',
    steps: [
      { id: 'dr1', label: 'Pickup: Burger Hub', instruction: 'Honda 70 par Burger Hub se order pickup karein', x: -13.6, z: 12, radius: 4.8, farePkr: 300, doneToast: 'Hot burger parcel picked up! (+Rs. 300)' },
      { id: 'dr2', label: 'Drop: Gulberg Apt', instruction: 'Order Gulberg Apartment deliver karein', x: 36, z: 12, radius: 5.2, farePkr: 1300, doneToast: 'Order #1 delivered! (+Rs. 1,300)' },
      { id: 'dr3', label: 'Pickup: Biryani Hub', instruction: 'Bismillah Biryani se order #2 uthayein', x: 13.6, z: 12, radius: 4.8, farePkr: 300, doneToast: 'Biryani parcel picked up! (+Rs. 300)' },
      { id: 'dr4', label: 'Drop: DHA Villa', instruction: 'Order #2 DHA Luxury Villa pohnchayein', x: 36, z: -48, radius: 5.2, farePkr: 1300, doneToast: 'Delivery shift complete! (+Rs. 1,300)' },
    ],
  },
  rickshaw_run: {
    jobId: 'rickshaw_run',
    env: 'city',
    assignVehicleType: 'rickshaw',
    assignVehicleId: 'taxi',
    steps: [
      { id: 'rr1', label: 'Sawari #1 Pickup', instruction: 'Taxi par Terminal se Sawari #1 ko bithayein', x: -54, z: 53.5, radius: 5.5, farePkr: 200, doneToast: 'Sawari #1 baith gayi! Ab Hospital chalo (+Rs. 200)' },
      { id: 'rr2', label: 'Drop: City Hospital', instruction: 'Sawari #1 ko City General Hospital utarein', x: 22, z: -68.5, radius: 5.8, farePkr: 1100, doneToast: 'Sawari #1 drop! (+Rs. 1,100 kiraya)' },
      { id: 'rr3', label: 'Sawari #2 Pickup', instruction: 'Gulberg Garments se Sawari #2 lein', x: 67.2, z: -2, radius: 5.5, farePkr: 200, doneToast: 'Sawari #2 baith gayi! Ab Electronics chalo (+Rs. 200)' },
      { id: 'rr4', label: 'Drop: Electronics', instruction: 'Sawari #2 ko Lahore Electronics utarein', x: -13.6, z: -2, radius: 5.5, farePkr: 1100, doneToast: 'Sawari #2 drop! (+Rs. 1,100 kiraya)' },
      { id: 'rr5', label: 'Sawari #3 Pickup', instruction: 'Model Town House se Sawari #3 lein', x: 36, z: -18, radius: 5.5, farePkr: 200, doneToast: 'Sawari #3 baith gayi! Ab Super Mart chalo (+Rs. 200)' },
      { id: 'rr6', label: 'Drop: Super Mart', instruction: 'Sawari #3 ko Punjab Super Mart utarein', x: 54, z: 53.5, radius: 5.8, farePkr: 1000, doneToast: 'Taxi / Rickshaw shift complete! (+Rs. 1,000)' },
    ],
  },
  showroom_agent: {
    jobId: 'showroom_agent',
    env: 'city',
    steps: [
      { id: 'sa1', label: 'New Car Lot', instruction: 'New Car Dealership se papers collect karein', x: -44, z: 27, radius: 5.0, farePkr: 1000, doneToast: 'New car documents ready! (+Rs. 1,000)' },
      { id: 'sa2', label: 'Indus Bank', instruction: 'Indus Bank mein buyer pay-order verify karein', x: 13.6, z: -3, radius: 4.8, farePkr: 1200, doneToast: 'Pay-order verified! (+Rs. 1,200)' },
      { id: 'sa3', label: 'Customer: Model Town', instruction: 'Model Town House par customer ko keys dein', x: 36, z: -18, radius: 5.2, farePkr: 1200, doneToast: 'Customer satisfied! (+Rs. 1,200)' },
      { id: 'sa4', label: 'Khan Autos Desk', instruction: 'Wapis Khan Autos Showroom close karein', x: -41, z: -18, radius: 4.8, farePkr: 1200, doneToast: 'Car sale deal closed! (+Rs. 1,200)' },
    ],
  },
  security_patrol: {
    jobId: 'security_patrol',
    env: 'city',
    steps: [
      { id: 'sp1', label: 'Check: Indus Bank', instruction: 'Indus Bank ATM aur lock check karein', x: 13.6, z: -3, radius: 4.8, farePkr: 800, doneToast: 'Indus Bank secure! (+Rs. 800)' },
      { id: 'sp2', label: 'Check: City Tower', instruction: 'City Tower Plaza entry patrol karein', x: 13.6, z: -34, radius: 4.8, farePkr: 800, doneToast: 'City Tower all clear! (+Rs. 800)' },
      { id: 'sp3', label: 'Check: Dairy Market', instruction: 'City Milk & Egg Market round lagayein', x: 39.5, z: -33, radius: 5.0, farePkr: 800, doneToast: 'Dairy Market safe! (+Rs. 800)' },
      { id: 'sp4', label: 'Check: Electronics', instruction: 'Lahore Electronics shutter check karein', x: -13.6, z: -2, radius: 4.8, farePkr: 800, doneToast: 'Electronics safe! (+Rs. 800)' },
      { id: 'sp5', label: 'Guard Supervisor', instruction: 'Wapis Gulberg Heights post par report dein', x: -13.6, z: -32, radius: 4.8, farePkr: 900, doneToast: 'Night patrol shift complete! (+Rs. 900)' },
    ],
  },
  vip_taxi: {
    jobId: 'vip_taxi',
    env: 'city',
    assignVehicleType: 'car',
    assignVehicleId: 'taxi',
    steps: [
      { id: 'vt1', label: 'VIP #1 Pickup', instruction: 'Taxi par Grand Central Hotel se VIP guest lein', x: 13.6, z: -50, radius: 5.5, farePkr: 250, doneToast: 'VIP #1 baith gaye! Ab DHA Villa chalo (+Rs. 250)' },
      { id: 'vt2', label: 'Drop: DHA Villa', instruction: 'VIP #1 ko DHA Luxury Villa utarein', x: 36, z: -48, radius: 5.5, farePkr: 1400, doneToast: 'VIP #1 drop! (+Rs. 1,400 kiraya)' },
      { id: 'vt3', label: 'VIP #2 Pickup', instruction: 'City General Hospital se VIP #2 lein', x: 22, z: -68.5, radius: 5.5, farePkr: 250, doneToast: 'VIP #2 baith gaye! Ab Super Mart chalo (+Rs. 250)' },
      { id: 'vt4', label: 'Drop: Super Mart', instruction: 'VIP #2 ko Punjab Super Mart utarein', x: 54, z: 53.5, radius: 5.8, farePkr: 1500, doneToast: 'VIP #2 drop! (+Rs. 1,500 kiraya)' },
      { id: 'vt5', label: 'VIP #3 Pickup', instruction: 'Model Town House se VIP #3 lein', x: 36, z: -18, radius: 5.5, farePkr: 300, doneToast: 'VIP #3 baith gaye! Ab Khan Autos chalo (+Rs. 300)' },
      { id: 'vt6', label: 'Drop: Khan Autos', instruction: 'VIP #3 ko Khan Autos Showroom drop karein', x: -41, z: -18, radius: 5.8, farePkr: 1500, doneToast: 'VIP Taxi shift complete! (+Rs. 1,500)' },
    ],
  },
  office_clerk: {
    jobId: 'office_clerk',
    env: 'city',
    steps: [
      { id: 'oc1', label: 'Indus Bank', instruction: 'Indus Bank se monthly statement uthayein', x: 13.6, z: -3, radius: 4.8, farePkr: 1200, doneToast: 'Bank statement picked! (+Rs. 1,200)' },
      { id: 'oc2', label: 'Lahore Electronics', instruction: 'Lahore Electronics se bill audit karein', x: -13.6, z: -2, radius: 4.8, farePkr: 1300, doneToast: 'Electronics bill verified! (+Rs. 1,300)' },
      { id: 'oc3', label: 'Furniture Mall', instruction: 'Home Furniture Mall mein receipt check karein', x: -30, z: 4, radius: 4.8, farePkr: 1400, doneToast: 'Furniture receipt cleared! (+Rs. 1,400)' },
      { id: 'oc4', label: 'City Tower Desk', instruction: 'Wapis City Tower Accounts desk par submit karein', x: 13.6, z: -34, radius: 4.8, farePkr: 1500, doneToast: 'Office accounts complete! (+Rs. 1,500)' },
    ],
  },
};
