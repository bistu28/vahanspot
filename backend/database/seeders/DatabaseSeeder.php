<?php

namespace Database\Seeders;

use App\Models\LiveLocation;
use App\Models\User;
use Illuminate\Database\Console\Seeds\WithoutModelEvents;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

class DatabaseSeeder extends Seeder
{

    /**
     * Seed the application's database.
     */
    public function run(): void
    {
        // 1. Admin User
        $admin = User::firstOrNew(['email' => 'admin@vahanspot.in']);
        $admin->public_id ??= (string) Str::uuid();
        $admin->name = 'System Administrator';
        $admin->password = Hash::make('Admin@VahanSpot2026!');
        $admin->role = 'admin';
        $admin->phone = '+91 99999 88888';
        $admin->avatar = 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80';
        $admin->sharing_enabled = false;
        $admin->email_verified_at = now();
        $admin->save();

        // 2. Drivers
        $drivers = [
            [
                'email' => 'driver@vahanspot.local',
                'name' => 'Rajesh Sharma',
                'phone' => '+91 98540 12345',
                'avatar' => 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150&auto=format&fit=crop&q=80',
                'vehicle_name' => 'Mahindra Bolero Maxi Truck',
                'vehicle_reg_number' => 'AS-11-DC-4821',
                'vehicle_type' => 'Pickup Truck',
                'driver_status' => 'available',
                'current_trip_status' => 'Standby • Ready for Dispatch',
                'sharing_enabled' => true,
                'lat' => 26.1445,
                'lng' => 91.7362,
                'accuracy' => 5.2,
                'speed' => 24.5,
                'bearing' => 85.0,
                'is_online' => true,
            ],
            [
                'email' => 'driver2@vahanspot.local',
                'name' => 'Bikram Gogoi',
                'phone' => '+91 97060 23456',
                'avatar' => 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=150&auto=format&fit=crop&q=80',
                'vehicle_name' => 'Tata Ace Gold Diesel',
                'vehicle_reg_number' => 'AS-01-EE-9012',
                'vehicle_type' => 'Light Commercial (Chota Hathi)',
                'driver_status' => 'busy',
                'current_trip_status' => 'Consignment Delivery to Dispur Supermarket',
                'sharing_enabled' => true,
                'lat' => 26.1550,
                'lng' => 91.7500,
                'accuracy' => 4.8,
                'speed' => 38.0,
                'bearing' => 140.0,
                'is_online' => true,
            ],
            [
                'email' => 'driver3@vahanspot.local',
                'name' => 'Dipankar Kalita',
                'phone' => '+91 94350 34567',
                'avatar' => 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=150&auto=format&fit=crop&q=80',
                'vehicle_name' => 'Ashok Leyland Dost+ XL',
                'vehicle_reg_number' => 'AS-01-FA-3141',
                'vehicle_type' => 'Commercial Mini Truck',
                'driver_status' => 'available',
                'current_trip_status' => 'Stationary • Paltan Bazaar Hub',
                'sharing_enabled' => true,
                'lat' => 26.1280,
                'lng' => 91.7820,
                'accuracy' => 6.1,
                'speed' => 0.0,
                'bearing' => 270.0,
                'is_online' => true,
            ],
            [
                'email' => 'driver4@vahanspot.local',
                'name' => 'Pranjal Das',
                'phone' => '+91 98640 45678',
                'avatar' => 'https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?w=150&auto=format&fit=crop&q=80',
                'vehicle_name' => 'Maruti Suzuki Super Carry',
                'vehicle_reg_number' => 'AS-01-GB-5566',
                'vehicle_type' => 'Mini Truck',
                'driver_status' => 'offline',
                'current_trip_status' => 'Shift Ended • Off Duty',
                'sharing_enabled' => false,
                'lat' => 26.1120,
                'lng' => 91.7100,
                'accuracy' => 12.0,
                'speed' => 0.0,
                'bearing' => 0.0,
                'is_online' => false,
            ],
        ];

        foreach ($drivers as $d) {
            $user = User::firstOrNew(['email' => $d['email']]);
            $user->public_id ??= (string) Str::uuid();
            $user->name = $d['name'];
            $user->password = Hash::make('VahanSpotTest!2026');
            $user->role = 'driver';
            $user->phone = $d['phone'];
            $user->avatar = $d['avatar'];
            $user->vehicle_name = $d['vehicle_name'];
            $user->vehicle_reg_number = $d['vehicle_reg_number'];
            $user->vehicle_type = $d['vehicle_type'];
            $user->driver_status = $d['driver_status'];
            $user->current_trip_status = $d['current_trip_status'];
            $user->sharing_enabled = $d['sharing_enabled'];
            $user->email_verified_at = now();
            $user->save();

            $observed = $d['is_online'] ? now() : now()->subHours(2);
            $heartbeat = $d['is_online'] ? now() : now()->subHours(2);

            LiveLocation::updateOrCreate(
                ['user_id' => $user->id],
                [
                    'latitude' => $d['lat'],
                    'longitude' => $d['lng'],
                    'accuracy' => $d['accuracy'],
                    'speed' => $d['speed'],
                    'bearing' => $d['bearing'],
                    'device_info' => 'Android App v1.2 (OnePlus Nord)',
                    'observed_at' => $observed,
                    'heartbeat_at' => $heartbeat,
                    'sequence' => 10,
                ],
            );
        }

        // 3. Users
        $users = [
            [
                'email' => 'user@vahanspot.local',
                'name' => 'Ananya Baruah',
                'phone' => '+91 98641 11223',
                'avatar' => 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150&auto=format&fit=crop&q=80',
                'sharing_enabled' => true,
                'lat' => 26.1480,
                'lng' => 91.7410,
                'accuracy' => 6.5,
                'speed' => 4.2,
                'bearing' => 95.0,
                'is_online' => true,
            ],
            [
                'email' => 'user2@vahanspot.local',
                'name' => 'Gaurav Medhi',
                'phone' => '+91 97061 22334',
                'avatar' => 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=150&auto=format&fit=crop&q=80',
                'sharing_enabled' => true,
                'lat' => 26.1600,
                'lng' => 91.7650,
                'accuracy' => 7.2,
                'speed' => 1.5,
                'bearing' => 180.0,
                'is_online' => true,
            ],
            [
                'email' => 'user3@vahanspot.local',
                'name' => 'Priyanka Saikia',
                'phone' => '+91 94352 33445',
                'avatar' => 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=150&auto=format&fit=crop&q=80',
                'sharing_enabled' => true,
                'lat' => 26.1350,
                'lng' => 91.7220,
                'accuracy' => 5.0,
                'speed' => 18.5,
                'bearing' => 310.0,
                'is_online' => true,
            ],
            [
                'email' => 'user4@vahanspot.local',
                'name' => 'Manash Borah',
                'phone' => '+91 98543 44556',
                'avatar' => 'https://images.unsplash.com/photo-1522075469751-3a6694fb2f61?w=150&auto=format&fit=crop&q=80',
                'sharing_enabled' => false,
                'lat' => 26.1050,
                'lng' => 91.6980,
                'accuracy' => 15.0,
                'speed' => 0.0,
                'bearing' => 0.0,
                'is_online' => false,
            ],
        ];

        foreach ($users as $u) {
            $user = User::firstOrNew(['email' => $u['email']]);
            $user->public_id ??= (string) Str::uuid();
            $user->name = $u['name'];
            $user->password = Hash::make('VahanSpotTest!2026');
            $user->role = 'user';
            $user->phone = $u['phone'];
            $user->avatar = $u['avatar'];
            $user->sharing_enabled = $u['sharing_enabled'];
            $user->email_verified_at = now();
            $user->save();

            $observed = $u['is_online'] ? now() : now()->subHours(3);
            $heartbeat = $u['is_online'] ? now() : now()->subHours(3);

            LiveLocation::updateOrCreate(
                ['user_id' => $user->id],
                [
                    'latitude' => $u['lat'],
                    'longitude' => $u['lng'],
                    'accuracy' => $u['accuracy'],
                    'speed' => $u['speed'],
                    'bearing' => $u['bearing'],
                    'device_info' => 'Samsung Galaxy A54 (Web Browser)',
                    'observed_at' => $observed,
                    'heartbeat_at' => $heartbeat,
                    'sequence' => 15,
                ],
            );
        }
    }
}
