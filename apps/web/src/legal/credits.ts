// Credits & licences. Each entry carries the notice its licence asks for. Kept in English for all languages:
// dataset names and licence titles are proper names, and the wording follows each licence.
import type { LegalDoc } from './privacy';

const SODL = 'https://datamall.lta.gov.sg/content/datamall/en/SingaporeOpenDataLicence.html';
const lta = (datasets: string) =>
  `Contains information from ${datasets}, accessed continuously from LTA DataMall (https://datamall.lta.gov.sg) and shown with the time of each update, which is made available under the terms of the Singapore Open Data Licence version 1.0 (${SODL}).`;

export const credits = (): LegalDoc => ({
  title: 'Credits & licences',
  sections: [
    { h: 'Land Transport Authority (Singapore)', p: [
      lta('Traffic Images, Estimated Travel Times, Traffic Incidents, Traffic Speed Bands, Faulty Traffic Lights, Train Service Alerts, Flood Alerts, Bus Arrival, Bus Routes, Bus Stops, GTFS Schedule (Train), Station Crowd Density Real Time, Station Crowd Density Forecast and Passenger Volume by Bus Stops'),
      'Changed: official notices (LTA train and bus advisories, PUB flood alerts, faulty traffic lights) are shown as published, filtered to those near the crossings. Road speeds are summarised per road into each checkpoint. Bus positions are shown only for buses on the routes crosslah! covers. The train timetable is reduced to the usual minutes and the last train from the stations a bus from Woodlands Checkpoint reaches.',
      'Flood alerts are issued by PUB, Singapore\'s National Water Agency, and published through LTA DataMall.',
      'Route lines derived from OpenStreetMap data (© OpenStreetMap contributors, Open Database Licence, https://www.openstreetmap.org/copyright), routed with OSRM (https://project-osrm.org), using LTA bus route stop sequences for services 160, 170, 170X and 950. Changed: simplified to about 10 m.',
      'Live road traffic for car trips: TomTom Routing API (https://developer.tomtom.com), © TomTom. Fetched for each visitor when the page opens, shown only to that visitor and never stored. Our server makes the request, so your location and device details are not sent to TomTom.',
      'Road alerts: contains information from Traffic Incidents, accessed from LTA DataMall (https://datamall.lta.gov.sg), made available under the terms of the Singapore Open Data Licence version 1.0 (https://data.gov.sg/open-data-licence). Changed: only incidents within about 4 km of each checkpoint are kept, for 24 hours.',
      'Traffic camera images and the one-hour camera replay: contains information from Traffic Images, accessed from data.gov.sg (https://data.gov.sg), made available under the terms of the Singapore Open Data Licence version 1.0 (https://data.gov.sg/open-data-licence). Images are shown from their published links; crosslah! does not store or alter them. Vehicles in each new image are found by an image-recognition model on Cloudflare Workers AI; only each vehicle\'s rough position and type are kept.',
      'Taxis near the checkpoints: contains information from Taxi Availability, accessed from data.gov.sg (https://data.gov.sg), made available under the terms of the Singapore Open Data Licence version 1.0 (https://data.gov.sg/open-data-licence). Changed: taxis are only counted near each checkpoint, and their positions are never kept.',
      'Rain near the checkpoints: contains information from Realtime Weather Readings across Singapore (rainfall, by the National Environment Agency), accessed from data.gov.sg (https://data.gov.sg), made available under the terms of the Singapore Open Data Licence version 1.0 (https://data.gov.sg/open-data-licence). Changed: only the heaviest 5-minute total at the stations near each checkpoint is used, to show whether it is raining and to adjust the driving estimate.',
      'Weather near the checkpoints: contains information from the 2-hour Weather Forecast (National Environment Agency), accessed from data.gov.sg (https://data.gov.sg), made available under the terms of the Singapore Open Data Licence version 1.0 (https://data.gov.sg/open-data-licence). Changed: only the forecasts for Woodlands and Tuas are used.',
      'Temperature and the day ahead: contains information from Realtime Weather Readings across Singapore (air temperature) and the 24-hour Weather Forecast (National Environment Agency), accessed from data.gov.sg (https://data.gov.sg), made available under the terms of the Singapore Open Data Licence version 1.0 (https://data.gov.sg/open-data-licence). Changed: only the Woodlands Avenue 9 and Tuas South stations and the north and west regions are used, and forecasts are reduced to dry, showers or thundery showers.',
      'ICA updates: posts by the Immigration & Checkpoints Authority on its official Facebook page (https://www.facebook.com/Immigration.Checkpoints.Authority/), shown only when you tap to load them, through Meta\'s Page Plugin and as published. crosslah! does not copy, store or change them.',
      'crosslah! combines this data with other sources to make its own estimates. Neither LTA nor any agency endorses crosslah! or its use of the data.',
    ] },
    { h: 'MET Malaysia (Malaysia)', p: [
      'Johor Bahru weather forecast: Malaysian Meteorological Department (MET Malaysia), via data.gov.my (https://developer.data.gov.my/realtime-api/weather), licensed under Creative Commons Attribution 4.0 (https://creativecommons.org/licenses/by/4.0/). Changed: reduced to rain or thunderstorms in the morning, afternoon or night, and translated.',
      'Weather warnings: Malaysian Meteorological Department (MET Malaysia), via data.gov.my (https://api.data.gov.my/weather/warning), licensed under Creative Commons Attribution 4.0 (https://creativecommons.org/licenses/by/4.0/). Changed: only land warnings that name Johor Bahru, Kulai or Kluang, or all of Johor, are shown, by their title and end time.',
    ] },
    { h: 'BAS.MY Johor (Malaysia)', p: [
      'Bus positions: GTFS Realtime feed for BAS.MY Johor Bahru, from Agensi Pengangkutan Awam Darat (APAD) via data.gov.my (https://developer.data.gov.my/realtime-api/gtfs-realtime), licensed under Creative Commons Attribution 4.0 (https://creativecommons.org/licenses/by/4.0/). Changed: reduced to the median speed of buses near JB CIQ, to which routes are on the road and which have a bus waiting at JB Sentral or Larkin, and to measured ride times. No bus position is shown.',
      'Bus timetables: GTFS Static feed for BAS.MY Johor Bahru, from Agensi Pengangkutan Awam Darat (APAD) via data.gov.my (https://api.data.gov.my/gtfs-static/mybas-johor), licensed under Creative Commons Attribution 4.0 (https://creativecommons.org/licenses/by/4.0/). Changed: reduced to the trips between JB Sentral or Larkin and the places crosslah! lists.',
    ] },
    { h: 'KTM trains (Malaysia)', p: [
      'Train timetables: GTFS Static feed of Keretapi Tanah Melayu Berhad (KTMB), via data.gov.my (https://api.data.gov.my/gtfs-static/ktmb), licensed under Creative Commons Attribution 4.0 (https://creativecommons.org/licenses/by/4.0/). Changed: reduced to the trains between JB Sentral and Kempas, Kulai and Kluang. KTMB does not endorse crosslah!.',
    ] },
    { h: 'Exchange rate (Malaysia)', p: [
      'SGD/MYR rate: Bank Negara Malaysia exchange rates (daily 12:00 middle rate), from data.gov.my (https://data.gov.my/data-catalogue/exchangerates_daily_1200), licensed under Creative Commons Attribution 4.0 (https://creativecommons.org/licenses/by/4.0/). Changed: only the SGD rate is shown, with a converter.',
      'Malaysian pump prices: Ministry of Finance Malaysia weekly fuel prices, from data.gov.my (https://data.gov.my/data-catalogue/fuelprice), licensed under Creative Commons Attribution 4.0 (https://creativecommons.org/licenses/by/4.0/). Changed: only the latest RON97, diesel and RON95 prices are shown.',
    ] },
    { h: 'Maps', p: [
      'Map data © OpenStreetMap contributors, available under the Open Database License (https://www.openstreetmap.org/copyright).',
      'Map tiles by OpenFreeMap (https://openfreemap.org), using the OpenMapTiles schema © OpenMapTiles (https://openmaptiles.org).',
      'Checkpoint and bus stop outlines are drawn from OpenStreetMap and are shared under the same licence.',
    ] },
    { h: 'Routes, timings and holidays', p: [
      'Bus routes, stops and time rules are compiled by crosslah! from publicly available operator information and may be out of date. Route names and operator names belong to their owners.',
      'Public and school holiday dates are compiled from public announcements and may shift when dates are confirmed.',
    ] },
    { h: 'Road condition', p: [
      "crosslah! also reads public traffic maps every 5 minutes to judge how slow each road is. The maps themselves are never shown: the app shows crosslah!'s own word for each part of a trip (clear, slowing, slow or jammed) or how many km of queue crosslah! works out from them, and the driving times use how much slower or quicker than usual each part is. They can also use how long the car queue on the maps is.",
    ] },
    { h: 'Anonymous reports', p: [
      'Waiting times come from people who chose to share their location anonymously. Thank you. Figures are shown only when at least 5 people contributed.',
    ] },
    { h: 'Other sites', p: [
      'Malaysia-side traffic links open jalanow.com, an independent site that crosslah! is not affiliated with.',
    ] },
    { h: 'Open-source software', p: [
      'crosslah! is built with React, MapLibre GL JS (BSD-3-Clause), Turf (MIT), Vite and the typefaces Archivo, Baloo 2, Barlow, Bricolage Grotesque, Hanken Grotesk, Instrument Sans, Mukta, Overpass, Plus Jakarta Sans and Zilla Slab (SIL Open Font License 1.1). The full licence texts are in /third-party-licenses.txt.',
    ] },
  ],
});
