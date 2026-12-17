import vehicles from "../lib/vehicle-sync.js";
export const config={schedule:"* * * * *"};
export default async function refresh(){
  await vehicles.refresh({});
}
