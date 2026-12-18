"use strict";
// Exact, reviewed glossary shared by manual templates and the backup writer.
// Never replace substrings in unknown trim names or translated sentences.
const words={"吉利银河":"Geely Galaxy","吉利汽车":"Geely","吉利":"Geely","一汽奔腾":"Bestune","小马":"Xiaoma",
    "星愿":"Xingyuan","比亚迪":"BYD","奇瑞":"Chery","纯电动":"Battery electric","汽油":"Gasoline","自动":"Automatic"};
function english(value){
  return Object.hasOwn(words,value)?words[value]:value;
}
module.exports={english};
