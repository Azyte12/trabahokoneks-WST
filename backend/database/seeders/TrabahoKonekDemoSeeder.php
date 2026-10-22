<?php

namespace Database\Seeders;

use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

class TrabahoKonekDemoSeeder extends Seeder
{
    public function run(): void
    {
        // DEV ONLY: fictional profiles, locations and service activity.
        // Upserts use known demo emails and never delete existing data.
        DB::transaction(function (): void {
            $now = now();
            $admin = $this->demoUser('demo.admin@trabahokonek.test', 'Demo Administrator', 'admin', '09990000001');
            $clients = [];
            foreach ([
                ['demo.client1@trabahokonek.test', 'Demo Client One', '09990000002', 'Poblacion', 12.7500, 121.4850],
                ['demo.client2@trabahokonek.test', 'Demo Client Two', '09990000003', 'Labasan', 12.7640, 121.4890],
                ['demo.client3@trabahokonek.test', 'Demo Client Three', '09990000004', 'Formon', 12.7420, 121.5000],
            ] as [$email, $name, $phone, $barangay, $lat, $lng]) {
                $user = $this->demoUser($email, $name, 'client', $phone);
                $profile = DB::table('client_profiles')->where('user_id', $user->user_id)->first();
                $attributes = ['address_barangay' => $barangay, 'default_latitude' => $lat, 'default_longitude' => $lng, 'updated_at' => $now];
                if ($profile) {
                    DB::table('client_profiles')->where('client_id', $profile->client_id)->update($attributes);
                    $clientId = $profile->client_id;
                } else {
                    $clientId = DB::table('client_profiles')->insertGetId($attributes + ['user_id' => $user->user_id, 'created_at' => $now], 'client_id');
                }
                $location = DB::table('service_locations')->where('client_id', $clientId)->where('address_label', 'Demo Home')->first();
                $locationAttrs = ['address_details' => 'Sample address only', 'barangay' => $barangay, 'municipality' => 'Bongabong', 'province' => 'Oriental Mindoro', 'latitude' => $lat, 'longitude' => $lng, 'is_default' => true, 'updated_at' => $now];
                if ($location) {
                    DB::table('service_locations')->where('location_id', $location->location_id)->update($locationAttrs);
                    $locationId = $location->location_id;
                } else {
                    $locationId = DB::table('service_locations')->insertGetId($locationAttrs + ['client_id' => $clientId, 'address_label' => 'Demo Home', 'created_at' => $now], 'location_id');
                }
                $clients[] = ['id' => $clientId, 'user_id' => $user->user_id, 'location_id' => $locationId, 'barangay' => $barangay, 'lat' => $lat, 'lng' => $lng];
            }

            $categories = [];
            foreach (['Electrical Repair', 'Plumbing', 'Carpentry', 'Appliance Repair', 'Painting'] as $name) {
                $row = DB::table('skill_categories')->where('category_name', $name)->first();
                if ($row) {
                    $categories[$name] = $row->category_id;
                } else {
                    $categories[$name] = DB::table('skill_categories')->insertGetId(['category_name' => $name, 'description' => 'Sample service category', 'is_active' => true, 'created_at' => $now, 'updated_at' => $now], 'category_id');
                }
            }

            // Coordinates are fictional test points near Bongabong, not real worker addresses.
            $workers = [];
            $sampleWorkers = [
                ['demo.worker01@trabahokonek.test','Demo Electrician A',12.7540,121.4820,'Electrical Repair',4,750,8,true,'Verified'],
                ['demo.worker02@trabahokonek.test','Demo Electrician B',12.7620,121.4900,'Electrical Repair',7,600,12,true,'Verified'],
                ['demo.worker03@trabahokonek.test','Demo Electrician C',12.7470,121.4930,'Electrical Repair',2,450,6,true,'Verified'],
                ['demo.worker04@trabahokonek.test','Demo Plumber A',12.7570,121.4760,'Plumbing',6,550,9,true,'Verified'],
                ['demo.worker05@trabahokonek.test','Demo Plumber B',12.7690,121.4960,'Plumbing',3,400,8,true,'Verified'],
                ['demo.worker06@trabahokonek.test','Demo Carpenter A',12.7430,121.4810,'Carpentry',10,850,15,true,'Verified'],
                ['demo.worker07@trabahokonek.test','Demo Appliance Technician',12.7580,121.5020,'Appliance Repair',5,700,10,true,'Verified'],
                ['demo.worker08@trabahokonek.test','Demo Painter A',12.7390,121.4950,'Painting',4,500,8,true,'Verified'],
                ['demo.worker09@trabahokonek.test','Demo Unverified Electrician',12.7510,121.4870,'Electrical Repair',1,350,5,true,'Pending'],
                ['demo.worker10@trabahokonek.test','Demo Unavailable Electrician',12.7530,121.4840,'Electrical Repair',8,900,12,false,'Verified'],
            ];
            foreach ($sampleWorkers as $i => [$email,$name,$lat,$lng,$skill,$years,$rate,$radius,$available,$verified]) {
                $user = $this->demoUser($email, $name, 'worker', sprintf('09991%06d', $i));
                $profile = DB::table('worker_profiles')->where('user_id', $user->user_id)->first();
                $attributes = ['verification_status' => $verified, 'operating_radius_km' => $radius, 'base_rate' => $rate, 'latitude' => $lat, 'longitude' => $lng, 'is_available' => $available, 'bio' => 'Fictional TrabahoKonek demonstration worker', 'years_experience' => $years, 'updated_at' => $now];
                if ($profile) {
                    DB::table('worker_profiles')->where('worker_id', $profile->worker_id)->update($attributes);
                    $workerId = $profile->worker_id;
                } else {
                    $workerId = DB::table('worker_profiles')->insertGetId($attributes + ['user_id' => $user->user_id, 'created_at' => $now], 'worker_id');
                }
                $workers[] = ['id' => $workerId, 'user_id' => $user->user_id, 'skill' => $skill, 'rate' => $rate, 'verified' => $verified, 'available' => $available];
                $skills = [$skill];
                if ($i === 0) $skills[] = 'Appliance Repair';
                if ($i === 5) $skills[] = 'Painting';
                foreach ($skills as $cat) {
                    DB::table('worker_skills')->updateOrInsert(
                        ['worker_id' => $workerId, 'category_id' => $categories[$cat]],
                        ['years_experience' => $years, 'updated_at' => $now, 'created_at' => $now]
                    );
                }
                for ($day = 1; $day <= 6; $day++) {
                    DB::table('worker_availability')->updateOrInsert(
                        ['worker_id' => $workerId, 'day_of_week' => $day, 'start_time' => '08:00:00', 'end_time' => '17:00:00'],
                        ['is_active' => true, 'updated_at' => $now, 'created_at' => $now]
                    );
                }
            }

            // Varied review distributions and completed jobs make ranking tests meaningful.
            // Demo bookings are tagged with a unique prefix for safe re-running.
            $ratingsByWorker = [
                0 => [5,5,5,4,5,5], 1 => [5,4,4,5], 2 => [4,4],
                3 => [5,4,5,5,4], 4 => [4,3,4], 5 => [5,5,5,4,5,5,5],
                6 => [5,4,4,5], 7 => [4,5,4], 9 => [5,5,5],
            ];
            foreach ($ratingsByWorker as $workerIndex => $scores) {
                $worker = $workers[$workerIndex];
                foreach ($scores as $j => $score) {
                    $client = $clients[($workerIndex + $j) % count($clients)];
                    $tag = sprintf('[TKDEMO-%02d-%02d]', $workerIndex, $j);
                    $existing = DB::table('service_requests')->where('job_description', 'like', $tag.'%')->first();
                    $bookedAt = now()->subDays(30 + $j + $workerIndex)->setTime(9, 0);
                    $attrs = [
                        'client_id' => $client['id'], 'worker_id' => $worker['id'],
                        'category_id' => $categories[$worker['skill']], 'location_id' => $client['location_id'],
                        'job_description' => $tag.' Fictional completed demonstration job',
                        'service_address' => 'Sample address, '.$client['barangay'].', Bongabong, Oriental Mindoro',
                        'service_latitude' => $client['lat'], 'service_longitude' => $client['lng'],
                        'scheduled_date' => $bookedAt, 'status' => 'Completed', 'total_amount' => $worker['rate'],
                        'completed_at' => (clone $bookedAt)->addHours(2), 'updated_at' => $now,
                    ];
                    if ($existing) {
                        $requestId = $existing->request_id;
                        // Preserve existing demo records on subsequent runs.
                    } else {
                        $requestId = DB::table('service_requests')->insertGetId($attrs + ['created_at' => $now], 'request_id');
                    }
                    DB::table('ratings_reviews')->updateOrInsert(['request_id' => $requestId], [
                        'client_id' => $client['id'], 'worker_id' => $worker['id'],
                        'rating_score' => $score, 'review_comment' => 'Fictional review for ranking tests',
                        'updated_at' => $now, 'created_at' => $now,
                    ]);
                    if (!$existing) {
                        DB::table('service_request_status_logs')->insert([
                            'request_id' => $requestId, 'changed_by' => $worker['user_id'],
                            'old_status' => 'In Progress', 'new_status' => 'Completed',
                            'remarks' => 'Fictional completed demo job', 'created_at' => $now,
                        ]);
                    }
                }
            }

            if (!DB::table('ranking_settings')->where('is_active', true)->exists()) {
                DB::table('ranking_settings')->insert([
                    'rating_weight' => 40, 'distance_weight' => 30,
                    'completed_jobs_weight' => 20, 'experience_weight' => 10,
                    'is_active' => true, 'updated_by' => $admin->user_id,
                    'created_at' => $now, 'updated_at' => $now,
                ]);
            }
        });
    }

    private function demoUser(string $email, string $name, string $role, string $phone): User
    {
        $user = User::where('email', $email)->first();
        if ($user) return $user;
        return User::create([
            'full_name' => $name, 'email' => $email,
            'password_hash' => Hash::make('DemoOnly!ChangeMe2026'),
            'role' => $role, 'contact_number' => $phone, 'account_status' => 'active',
        ]);
    }
}
